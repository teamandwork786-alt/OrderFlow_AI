import {
  AdminProductListSchema,
  AdminProductSchema,
  EmailOutboxListSchema,
  OfflineConflictListSchema,
  OperationsSettingsSchema,
  ProductImageListSchema,
  ProductImageSchema,
  type AdminProduct,
  type OfflineConflictList,
  type OperationsSettings,
  type ProductImage,
  TrackingStatusSchema,
  type EmailOutboxItem,
  type TrackingStatus
} from "@orderflow/shared";
import { apiBaseUrl, createApiError, sendWithCsrf } from "./api-client.js";

export async function fetchEmailOutbox(page: number): Promise<{
  items: EmailOutboxItem[];
  total: number;
  page: number;
  page_size: number;
}> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/admin/email-outbox?page=${page}&page_size=20`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return EmailOutboxListSchema.parse(await response.json());
}

/** Public status link. Returns null when the link is not valid. */
export async function fetchTrackingStatus(
  orderNumber: string,
  token: string
): Promise<TrackingStatus | null> {
  const query = new URLSearchParams({ token });
  const response = await fetch(
    `${apiBaseUrl}/api/v1/storefront/orders/${encodeURIComponent(orderNumber)}?${query.toString()}`,
    { referrerPolicy: "no-referrer" }
  );
  if (response.status === 404) return null;
  if (!response.ok) throw await createApiError(response);
  return TrackingStatusSchema.parse(await response.json());
}

export async function fetchAdminProducts(page: number): Promise<{
  items: AdminProduct[];
  total: number;
  page: number;
  page_size: number;
}> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/admin/products?page=${page}&page_size=20`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return AdminProductListSchema.parse(await response.json());
}

export interface ProductForm {
  title: string;
  description: string;
  price_pkr: string;
  availability: "AVAILABLE" | "HIDDEN" | "OUT_OF_STOCK";
}

export async function createProduct(form: ProductForm): Promise<AdminProduct> {
  return AdminProductSchema.parse(
    await sendWithCsrf(
      "POST",
      "/api/v1/admin/products",
      JSON.stringify(form),
      true
    )
  );
}

export async function updateProduct(
  id: string,
  form: Partial<ProductForm>
): Promise<AdminProduct> {
  return AdminProductSchema.parse(
    await sendWithCsrf(
      "PATCH",
      `/api/v1/admin/products/${id}`,
      JSON.stringify(form),
      true
    )
  );
}

export async function uploadProductImages(
  id: string,
  files: File[]
): Promise<ProductImage[]> {
  const data = new FormData();
  for (const file of files) data.append("images", file);
  const payload = await sendWithCsrf(
    "POST",
    `/api/v1/admin/products/${id}/images`,
    data,
    false
  );
  return ProductImageListSchema.parse(payload).items;
}

export async function updateProductImage(
  id: string,
  imageId: string,
  change: { is_active?: boolean; sort_order?: number }
): Promise<ProductImage> {
  return ProductImageSchema.parse(
    await sendWithCsrf(
      "PATCH",
      `/api/v1/admin/products/${id}/images/${imageId}`,
      JSON.stringify(change),
      true
    )
  );
}

export async function fetchSettings(): Promise<OperationsSettings> {
  const response = await fetch(`${apiBaseUrl}/api/v1/settings`, {
    credentials: "include"
  });
  if (!response.ok) throw await createApiError(response);
  return OperationsSettingsSchema.parse(await response.json());
}

export async function updateSettings(change: {
  delivery_charge_pkr?: string;
  sla_unstarted_hours?: number;
  stock_hold_hours?: number;
  reason: string;
}): Promise<OperationsSettings> {
  return OperationsSettingsSchema.parse(
    await sendWithCsrf(
      "PATCH",
      "/api/v1/settings/operations",
      JSON.stringify(change),
      true
    )
  );
}

export async function updateAdminStaffMode(change: {
  enabled: boolean;
  reason: string;
}): Promise<OperationsSettings> {
  return OperationsSettingsSchema.parse(
    await sendWithCsrf(
      "PATCH",
      "/api/v1/settings/admin-staff-mode",
      JSON.stringify(change),
      true
    )
  );
}

export async function updateOfflineDispatchOverride(change: {
  request_id: string;
  enabled: boolean;
  reason: string;
}): Promise<OperationsSettings> {
  return OperationsSettingsSchema.parse(
    await sendWithCsrf(
      "PATCH",
      "/api/v1/settings/offline-dispatch-override",
      JSON.stringify(change),
      true
    )
  );
}

export async function fetchOfflineConflicts(
  status: "open" | "reviewed" | "all",
  page: number
): Promise<OfflineConflictList> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/admin/offline-conflicts?status=${status}&page=${page}&page_size=20`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return OfflineConflictListSchema.parse(await response.json());
}

export async function reviewOfflineConflict(id: string): Promise<void> {
  await sendWithCsrf(
    "POST",
    `/api/v1/admin/offline-conflicts/${encodeURIComponent(id)}/review`,
    "{}",
    true
  );
}
