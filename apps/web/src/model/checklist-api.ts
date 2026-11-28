import {
  AttentionSummarySchema,
  ExceptionNoteSchema,
  StaffOrderSchema,
  TimelineSchema,
  type AddNoteBody,
  type AttentionGroup,
  type ChecklistActionBody,
  type ExceptionNote,
  type StaffOrder,
  type TimelineEntry
} from "@orderflow/shared";
import { apiBaseUrl, createApiError, sendWithCsrf } from "./api-client.js";

export async function changeChecklistStep(
  orderId: string,
  step: number,
  action: "complete" | "undo",
  body: ChecklistActionBody
): Promise<StaffOrder> {
  return StaffOrderSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/orders/${encodeURIComponent(orderId)}/checklist/${step}/${action}`,
      JSON.stringify(body),
      true
    )
  );
}

export async function addOrderNote(
  orderId: string,
  body: AddNoteBody
): Promise<ExceptionNote> {
  return ExceptionNoteSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/orders/${encodeURIComponent(orderId)}/notes`,
      JSON.stringify(body),
      true
    )
  );
}

export async function fetchTimeline(orderId: string): Promise<TimelineEntry[]> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/orders/${encodeURIComponent(orderId)}/timeline`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return TimelineSchema.parse(await response.json()).items;
}

export async function fetchAttention(): Promise<AttentionGroup[]> {
  const response = await fetch(`${apiBaseUrl}/api/v1/orders/attention`, {
    credentials: "include"
  });
  if (!response.ok) throw await createApiError(response);
  return AttentionSummarySchema.parse(await response.json()).groups;
}
