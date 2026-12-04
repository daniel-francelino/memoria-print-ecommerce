import { ImagePlus, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { replySupportTicket } from "@/lib/site/support/support-admin.functions";
import {
  pickStaffImages,
  supportUploadFailureMessages,
} from "@/lib/site/support/support-admin-upload";
import {
  discardSupportReplyImages,
  SupportUploadField,
  uploadSupportReplyImages,
} from "@/lib/site/support/support-admin-upload.functions";
import {
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SUPPORT_ATTACHMENT_MIMES,
  SUPPORT_BODY_MAX,
  type SupportAttachmentInput,
} from "@/lib/site/support/support-types";
import { SupportText } from "./support-texts";
import { useSupportAction } from "./use-support-action";

const REPLY_ROWS = 6;
const ACCEPT = SUPPORT_ATTACHMENT_MIMES.join(",");

const uploadImages = async (images: File[]) => {
  if (images.length === 0)
    return { ok: true as const, attachments: [] as SupportAttachmentInput[] };
  const form = new FormData();
  for (const image of images) form.append(SupportUploadField.Files, image, image.name);
  return uploadSupportReplyImages({ data: form });
};

export function SupportReplyForm({ number, version }: { number: number; version: number }) {
  const { busy, run } = useSupportAction();
  const [body, setBody] = useState("");
  const [needsInfo, setNeedsInfo] = useState(false);
  const [images, setImages] = useState<File[]>([]);
  const [sent, setSent] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const ready = body.trim().length > 0;

  function pick(list: FileList | null) {
    const { accepted, rejection } = pickStaffImages(images.length, Array.from(list ?? []));
    if (rejection) toast.error(supportUploadFailureMessages[rejection]);
    setImages((current) => (accepted.length > 0 ? [...current, ...accepted] : current));
    if (input.current) input.current.value = "";
  }

  async function submit() {
    if (!ready) return;
    let uploaded: SupportAttachmentInput[] = [];
    const done = await run(
      async () => {
        const upload = await uploadImages(images);
        if (!upload.ok) return upload;
        uploaded = upload.attachments;
        return replySupportTicket({
          data: { number, body, needsInfo, attachments: uploaded, version },
        });
      },
      SupportText.ReplySent,
      async () => {
        if (uploaded.length > 0)
          await discardSupportReplyImages({ data: { attachments: uploaded } }).catch(() => null);
      },
    );
    if (done) {
      setSent(true);
      setBody("");
      setNeedsInfo(false);
      setImages([]);
    }
  }

  return (
    <SectionCard title={SupportText.ReplyTitle}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="text-sm text-muted-foreground">{SupportText.ReplyVisibleHint}</p>
        <TextAreaField
          id="support-reply"
          label={SupportText.ReplyLabel}
          value={body}
          onValueChange={(value) => {
            setSent(false);
            setBody(value);
          }}
          maxLength={SUPPORT_BODY_MAX}
          rows={REPLY_ROWS}
          readOnly={busy}
        />

        <div className="flex items-start gap-2">
          <Checkbox
            id="support-needs-info"
            checked={needsInfo}
            disabled={busy}
            onCheckedChange={(value) => setNeedsInfo(value === true)}
          />
          <div className="space-y-0.5">
            <Label htmlFor="support-needs-info">{SupportText.ReplyNeedsInfo}</Label>
            <p className="text-xs text-muted-foreground">{SupportText.ReplyNeedsInfoHint}</p>
          </div>
        </div>

        <div className="space-y-2">
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            onChange={(event) => pick(event.target.files)}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy || images.length >= SUPPORT_ATTACHMENT_MAX_COUNT}
            onClick={() => input.current?.click()}
          >
            <ImagePlus aria-hidden />
            {SupportText.ReplyImages}
          </Button>
          <p className="text-xs text-muted-foreground">{SupportText.ReplyImagesHint}</p>
          {images.length > 0 ? (
            <ul className="space-y-1">
              {images.map((image, index) => (
                <li
                  key={`${image.name}-${index}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-1.5 text-sm"
                >
                  <span className="truncate">{image.name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    disabled={busy}
                    aria-label={`${SupportText.ReplyImageRemove}: ${image.name}`}
                    onClick={() => setImages((current) => current.filter((_, i) => i !== index))}
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <Button
          type="submit"
          loading={busy}
          disabled={!ready}
          aria-describedby="support-reply-status"
        >
          {SupportText.ReplySend}
        </Button>
        <p id="support-reply-status" role="status" className="text-sm text-muted-foreground">
          {sent ? SupportText.ReplySent : ready ? "" : SupportText.ReplyEmptyReason}
        </p>
      </form>
    </SectionCard>
  );
}
