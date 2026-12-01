import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import {
  disputeBuildInput,
  disputeDecideInput,
  disputeOrderInput,
  disputePackInput,
} from "./schemas";
import {
  disputeNoteRequired,
  disputeOverviewRowOf,
  disputeOverviewSchema,
  disputePackSnapshotSchema,
  disputeWriteResultSchema,
  type DisputeOverviewRow,
  type DisputePackSnapshot,
} from "./types";

const JSON_INDENT = 2;
const LOAD_ERROR = "Não foi possível carregar as disputas.";
const WRITE_ERROR = "Não foi possível salvar o pacote de evidências.";
const PACK_ERROR = "Não foi possível abrir o pacote de evidências.";
const NOTE_ERROR = "Informe a observação (de 3 a 300 caracteres).";

export const getOrderDisputes = createServerFn({ method: "GET" })
  .validator(disputeOrderInput)
  .handler(async ({ data }): Promise<Result<{ rows: DisputeOverviewRow[] }>> => {
    const caller = await requireActionServer(Action.Payments.Resolve);
    if (!caller) return denied;
    const { data: raw, error } = await caller.supabase.rpc("dispute_evidence_overview", {
      p_order: data.orderId,
    });
    if (error) return fail(error, LOAD_ERROR);
    const parsed = disputeOverviewSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, code: "unavailable", message: LOAD_ERROR };
    return { ok: true, rows: parsed.data.map(disputeOverviewRowOf) };
  });

export const buildDisputeEvidence = createServerFn({ method: "POST" })
  .validator(disputeBuildInput)
  .handler(async ({ data }): Promise<Result<{ replay: boolean }>> => {
    const caller = await requireActionServer(Action.Payments.Resolve);
    if (!caller) return denied;
    const { data: raw, error } = await caller.supabase.rpc("dispute_evidence_build", {
      p_dispute: data.disputeId,
    });
    if (error) return fail(error, WRITE_ERROR);
    const parsed = disputeWriteResultSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, code: "unavailable", message: WRITE_ERROR };
    return { ok: true, replay: parsed.data.replay };
  });

export const decideDisputeEvidence = createServerFn({ method: "POST" })
  .validator(disputeDecideInput)
  .handler(async ({ data }): Promise<Result<{ replay: boolean }>> => {
    const caller = await requireActionServer(Action.Payments.Resolve);
    if (!caller) return denied;
    if (disputeNoteRequired(data.action) && data.note === null) {
      return { ok: false, code: "invalid", message: NOTE_ERROR };
    }
    const { data: raw, error } = await caller.supabase.rpc("dispute_evidence_decide", {
      p_pack: data.packId,
      p_action: data.action,
      ...(data.note === null ? {} : { p_note: data.note }),
    });
    if (error) return fail(error, WRITE_ERROR);
    const parsed = disputeWriteResultSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, code: "unavailable", message: WRITE_ERROR };
    return { ok: true, replay: parsed.data.replay };
  });

export const exportDisputeEvidence = createServerFn({ method: "POST" })
  .validator(disputePackInput)
  .handler(async ({ data }): Promise<Result<{ pack: DisputePackSnapshot }>> => {
    const caller = await requireActionServer(Action.Payments.Resolve);
    if (!caller) return denied;
    const { data: row, error } = await caller.supabase.rpc("dispute_evidence_export", {
      p_pack: data.packId,
    });
    if (error) return fail(error, PACK_ERROR);
    const parsed = disputePackSnapshotSchema.safeParse(row);
    if (!parsed.success) return { ok: false, code: "unavailable", message: PACK_ERROR };
    const pack = parsed.data;
    return {
      ok: true,
      pack: {
        id: pack.id,
        revision: pack.revision,
        hash: pack.snapshot_hash,
        json: JSON.stringify(pack.snapshot, null, JSON_INDENT),
      },
    };
  });
