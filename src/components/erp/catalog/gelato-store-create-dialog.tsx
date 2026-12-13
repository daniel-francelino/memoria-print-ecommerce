import { useQuery } from "@tanstack/react-query";
import { CloudUpload } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { InlineNote } from "@/components/erp/catalog/external-supply-parts";
import { GelatoStoreImagePicker } from "@/components/erp/catalog/gelato-store-image-picker";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { SelectField, TextField, type SelectOption } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  STORE_CREATE_CONFIRM_LABEL,
  STORE_CREATE_DESCRIPTION,
  STORE_CREATE_SUCCESS,
  STORE_CREATE_TITLE,
  STORE_IMAGE_NEEDS_MAPPING_NOTE,
  STORE_IMAGE_STEP_TITLE,
  STORE_MAPPING_EMPTY_NOTE,
  STORE_MAPPING_NONE_LABEL,
  STORE_MAPPING_NONE_VALUE,
  STORE_MAPPING_NOTE,
  STORE_MAPPING_NOT_EXTERNAL_NOTE,
  STORE_MAPPING_TITLE,
  STORE_PRECHECK_BLOCKERS_TITLE,
  STORE_PRECHECK_FAILED,
  STORE_PRECHECK_LOADING,
  STORE_PRECHECK_NEEDS_INPUT_NOTE,
  STORE_PRECHECK_OK,
  STORE_PRECHECK_STEP_TITLE,
  STORE_PRECHECK_WARNINGS_TITLE,
  STORE_TEMPLATE_AREA_LABEL,
  STORE_TEMPLATE_ID_HINT,
  STORE_TEMPLATE_ID_INVALID,
  STORE_TEMPLATE_ID_LABEL,
  STORE_TEMPLATE_NO_VARIANTS,
  STORE_TEMPLATE_PLACEHOLDER_LABEL,
  STORE_TEMPLATE_PLACEHOLDER_MULTIPLE,
  STORE_TEMPLATE_PLACEHOLDER_NONE,
  STORE_TEMPLATE_PX_LABEL,
  STORE_TEMPLATE_READ_BUSY,
  STORE_TEMPLATE_READ_FAILED,
  STORE_TEMPLATE_READ_LABEL,
  STORE_TEMPLATE_SAVED_LABEL,
  STORE_TEMPLATE_SAVED_PLACEHOLDER,
  STORE_TEMPLATE_STEP_TITLE,
  STORE_TEMPLATE_TITLE_LABEL,
  STORE_TEMPLATE_UID_LABEL,
  STORE_TEMPLATE_VARIANT_LABEL,
  buildMappingPayload,
  canConfirmCreate,
  firstMappedTemplateVariant,
  formatAreaMm,
  formatPx,
  storeIssueLine,
  suggestMapping,
} from "@/lib/erp/catalog/gelato-store-view";
import { Supply, type Variant } from "@/lib/erp/catalog/types";
import { STORE_PRINT_DPI, requiredPx } from "@/lib/erp/pod/store-image-candidates";
import {
  createGelatoStoreProduct,
  inspectGelatoTemplate,
  listGelatoTemplates,
  runStorePrecheck,
} from "@/lib/erp/pod/store.functions";
import { STORE_ID_PATTERN } from "@/lib/erp/pod/store/types";
import { QueryKey } from "@/lib/shared/query-keys";
import type { PodTemplate } from "@/lib/shared/pod/types";

const isExternal = (variant: Variant) => variant.supply === Supply.External;

function TemplateSummary({ template }: { template: PodTemplate }) {
  return (
    <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
      <p className="font-medium text-foreground">
        {STORE_TEMPLATE_TITLE_LABEL}: {template.title || template.name}
      </p>
      {template.variants.length === 0 ? (
        <InlineNote>{STORE_TEMPLATE_NO_VARIANTS}</InlineNote>
      ) : null}
      <ul className="space-y-2">
        {template.variants.map((item) => {
          const placeholder =
            item.imagePlaceholders.length === 1 ? item.imagePlaceholders[0] : null;
          const px = placeholder
            ? requiredPx({ widthMm: placeholder.widthMm, heightMm: placeholder.heightMm })
            : null;
          return (
            <li key={item.id} className="space-y-0.5 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
                {STORE_TEMPLATE_VARIANT_LABEL}: {item.title}
              </p>
              {item.options.map((option) => (
                <p key={option.name}>
                  {option.name}: {option.value}
                </p>
              ))}
              <p className="break-all">
                {STORE_TEMPLATE_UID_LABEL}: {item.productUid}
              </p>
              {item.imagePlaceholders.length === 0 ? (
                <p>{STORE_TEMPLATE_PLACEHOLDER_NONE}</p>
              ) : null}
              {item.imagePlaceholders.length > 1 ? (
                <p>{STORE_TEMPLATE_PLACEHOLDER_MULTIPLE}</p>
              ) : null}
              {placeholder ? (
                <>
                  <p>
                    {STORE_TEMPLATE_PLACEHOLDER_LABEL}: {placeholder.name}
                  </p>
                  <p>
                    {STORE_TEMPLATE_AREA_LABEL}:{" "}
                    {formatAreaMm(placeholder.widthMm, placeholder.heightMm)}
                  </p>
                  {px ? (
                    <p>
                      {STORE_TEMPLATE_PX_LABEL}: {formatPx(px.width, px.height)} ({STORE_PRINT_DPI}{" "}
                      DPI)
                    </p>
                  ) : null}
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function GelatoStoreCreateDialog({
  open,
  onOpenChange,
  productId,
  variants,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: string;
  variants: Variant[];
  onCreated: () => Promise<void>;
}) {
  const baseId = useId();
  const { busy, run } = useServerAction();
  const [templateId, setTemplateId] = useState("");
  const [inspectedId, setInspectedId] = useState("");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [imageVersionId, setImageVersionId] = useState("");

  const trimmedId = templateId.trim();
  const idValid = STORE_ID_PATTERN.test(trimmedId);

  const saved = useQuery({
    queryKey: [QueryKey.PodStoreTemplates],
    queryFn: () => listGelatoTemplates(),
    enabled: open,
  });
  const savedOptions: SelectOption[] = saved.data?.ok
    ? saved.data.templates.map((item) => ({ value: item.id, label: item.label }))
    : [];

  const inspected = useQuery({
    queryKey: [QueryKey.PodStoreTemplate, inspectedId],
    queryFn: () => inspectGelatoTemplate({ data: { templateId: inspectedId } }),
    enabled: inspectedId !== "",
    retry: false,
    refetchOnWindowFocus: false,
  });
  const template =
    inspectedId === trimmedId && inspected.data?.ok ? inspected.data.template : undefined;
  const readFailure =
    inspectedId === trimmedId && inspectedId !== ""
      ? inspected.data && !inspected.data.ok
        ? inspected.data.message
        : inspected.isError
          ? STORE_TEMPLATE_READ_FAILED
          : null
      : null;

  const mappingVariants = useMemo(
    () => variants.map((item) => ({ id: item.id, external: isExternal(item) })),
    [variants],
  );
  const templateVariantIds = useMemo(
    () => (template ? template.variants.map((item) => item.id) : []),
    [template],
  );
  const suggested = useMemo(
    () => suggestMapping(mappingVariants, templateVariantIds),
    [mappingVariants, templateVariantIds],
  );
  const mapping = useMemo(() => {
    const merged: Record<string, string> = {};
    for (const variant of mappingVariants) {
      if (!variant.external) continue;
      const chosen = choices[variant.id] ?? suggested[variant.id] ?? "";
      if (chosen !== "" && chosen !== STORE_MAPPING_NONE_VALUE) merged[variant.id] = chosen;
    }
    return merged;
  }, [choices, mappingVariants, suggested]);
  const payload = useMemo(
    () => buildMappingPayload(mappingVariants, mapping),
    [mappingVariants, mapping],
  );
  const imageTemplateVariant = firstMappedTemplateVariant(payload);

  const variantLabel = (variantId: string) => {
    const found = variants.find((item) => item.id === variantId);
    return found ? `${found.sku} ${found.label}`.trim() : variantId;
  };

  const precheckReady = template !== undefined && payload.length > 0 && imageVersionId !== "";
  const precheck = useQuery({
    queryKey: [QueryKey.PodStorePrecheck, productId, trimmedId, payload, imageVersionId],
    queryFn: () =>
      runStorePrecheck({
        data: { productId, templateId: trimmedId, mapping: payload, imageVersionId },
      }),
    enabled: precheckReady,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const precheckData = precheck.data?.ok ? precheck.data : null;
  const dpi = precheckData?.imageEvaluation?.dpi ?? STORE_PRINT_DPI;

  const readTemplate = () => {
    setChoices({});
    setImageVersionId("");
    setInspectedId(trimmedId);
  };

  const submit = async () => {
    const created = await run(
      () =>
        createGelatoStoreProduct({
          data: { productId, templateId: trimmedId, mapping: payload, imageVersionId },
        }),
      {
        success: (result) =>
          result.warning ? `${STORE_CREATE_SUCCESS} ${result.warning}` : STORE_CREATE_SUCCESS,
      },
    );
    await onCreated();
    if (created) onOpenChange(false);
  };

  const confirmEnabled = canConfirmCreate({
    mappingCount: payload.length,
    imageVersionId,
    precheckLoading: precheck.isFetching,
    precheckOk: precheckData ? precheckData.precheck.ok : null,
    busy,
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={CloudUpload}
      title={STORE_CREATE_TITLE}
      description={STORE_CREATE_DESCRIPTION}
      busy={busy}
      submitLabel={STORE_CREATE_CONFIRM_LABEL}
      submitIcon={CloudUpload}
      submitDisabled={!confirmEnabled}
      onSubmit={submit}
      size="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
      bodyClassName="space-y-5"
    >
      <FieldGroup legend={STORE_TEMPLATE_STEP_TITLE}>
        {savedOptions.length > 0 ? (
          <SelectField
            id={`${baseId}-saved`}
            label={STORE_TEMPLATE_SAVED_LABEL}
            placeholder={STORE_TEMPLATE_SAVED_PLACEHOLDER}
            value={savedOptions.some((item) => item.value === trimmedId) ? trimmedId : ""}
            onValueChange={setTemplateId}
            options={savedOptions}
            disabled={busy}
          />
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <TextField
              id={`${baseId}-template`}
              label={STORE_TEMPLATE_ID_LABEL}
              value={templateId}
              onValueChange={setTemplateId}
              maxLength={100}
              hint={STORE_TEMPLATE_ID_HINT}
              error={trimmedId !== "" && !idValid ? STORE_TEMPLATE_ID_INVALID : undefined}
              disabled={busy}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={!idValid || busy || (inspected.isFetching && inspectedId === trimmedId)}
            onClick={readTemplate}
          >
            {inspected.isFetching && inspectedId === trimmedId
              ? STORE_TEMPLATE_READ_BUSY
              : STORE_TEMPLATE_READ_LABEL}
          </Button>
        </div>
        {readFailure ? (
          <p role="alert" className="text-xs text-destructive">
            {readFailure}
          </p>
        ) : null}
        {template ? <TemplateSummary template={template} /> : null}
      </FieldGroup>

      {template ? (
        <FieldGroup legend={STORE_MAPPING_TITLE}>
          <InlineNote>{STORE_MAPPING_NOTE}</InlineNote>
          <div className="space-y-3">
            {variants.map((variant) => {
              const external = isExternal(variant);
              const used = new Set(
                Object.entries(mapping)
                  .filter(([id]) => id !== variant.id)
                  .map(([, value]) => value),
              );
              const options: SelectOption[] = [
                { value: STORE_MAPPING_NONE_VALUE, label: STORE_MAPPING_NONE_LABEL },
                ...template.variants.map((item) => ({
                  value: item.id,
                  label: item.title,
                  disabled: used.has(item.id),
                })),
              ];
              return (
                <SelectField
                  key={variant.id}
                  id={`${baseId}-map-${variant.id}`}
                  label={`${variant.sku} ${variant.label}`.trim()}
                  value={mapping[variant.id] ?? STORE_MAPPING_NONE_VALUE}
                  onValueChange={(value) =>
                    setChoices((prev) => ({ ...prev, [variant.id]: value }))
                  }
                  options={options}
                  disabled={busy || !external}
                  {...(external ? {} : { error: STORE_MAPPING_NOT_EXTERNAL_NOTE })}
                />
              );
            })}
          </div>
          {payload.length === 0 ? <InlineNote>{STORE_MAPPING_EMPTY_NOTE}</InlineNote> : null}
        </FieldGroup>
      ) : null}

      {template ? (
        <FieldGroup legend={STORE_IMAGE_STEP_TITLE}>
          {imageTemplateVariant ? (
            <GelatoStoreImagePicker
              productId={productId}
              templateId={trimmedId}
              templateVariantId={imageTemplateVariant}
              value={imageVersionId}
              onChange={setImageVersionId}
              disabled={busy}
            />
          ) : (
            <InlineNote>{STORE_IMAGE_NEEDS_MAPPING_NOTE}</InlineNote>
          )}
        </FieldGroup>
      ) : null}

      <FieldGroup legend={STORE_PRECHECK_STEP_TITLE}>
        <div aria-live="polite" className="space-y-2 text-sm">
          {!precheckReady ? <InlineNote>{STORE_PRECHECK_NEEDS_INPUT_NOTE}</InlineNote> : null}
          {precheckReady && precheck.isFetching ? (
            <InlineNote>{STORE_PRECHECK_LOADING}</InlineNote>
          ) : null}
          {precheckReady &&
          !precheck.isFetching &&
          (precheck.isError || precheck.data?.ok === false) ? (
            <p role="alert" className="text-xs text-destructive">
              {precheck.data && !precheck.data.ok ? precheck.data.message : STORE_PRECHECK_FAILED}
            </p>
          ) : null}
          {precheckReady && !precheck.isFetching && precheckData ? (
            <>
              {precheckData.precheck.blockers.length > 0 ? (
                <div className="space-y-1">
                  <p className="font-medium text-destructive">{STORE_PRECHECK_BLOCKERS_TITLE}</p>
                  <ul className="list-disc space-y-0.5 pl-5 text-xs text-destructive">
                    {precheckData.precheck.blockers.map((issue) => {
                      const line = storeIssueLine(issue, variantLabel, dpi);
                      return <li key={line}>{line}</li>;
                    })}
                  </ul>
                </div>
              ) : (
                <InlineNote>{STORE_PRECHECK_OK}</InlineNote>
              )}
              {precheckData.precheck.warnings.length > 0 ? (
                <div className="space-y-1">
                  <p className="font-medium text-foreground">{STORE_PRECHECK_WARNINGS_TITLE}</p>
                  <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                    {precheckData.precheck.warnings.map((issue) => {
                      const line = storeIssueLine(issue, variantLabel, dpi);
                      return <li key={line}>{line}</li>;
                    })}
                  </ul>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </FieldGroup>
    </FormDialog>
  );
}
