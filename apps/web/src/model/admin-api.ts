import {
  AdminProductListSchema,
  AdminProductSchema,
  CsrfTokenSchema,
  EmailOutboxListSchema,
  OperationsSettingsSchema,
  ProductImageListSchema,
  ProductImageSchema,
  type AdminProduct,
  type OperationsSettings,
  type ProductImage,
  TrackingStatusSchema,
  type EmailOutboxItem,
  type TrackingStatus
} from "@orderflow/shared";
import { apiBaseUrl, createApiError } from "./api-client.js";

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

async function csrfToken(): Promise<string> {
  const response = await fetch(`${apiBaseUrl}/api/v1/auth/csrf`, {
    credentials: "include"
  });
  if (!response.ok) throw await createApiError(response);
  return CsrfTokenSchema.parse(await response.json()).csrf_token;
}

async function send(
  method: "POST" | "PATCH",
  path: string,
  body: BodyInit,
  json: boolean
): Promise<unknown> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    credentials: "include",
    headers: {
      "X-CSRF-Token": await csrfToken(),
      ...(json ? { "Content-Type": "application/json" } : {})
    },
    body
  });
  if (!response.ok) throw await createApiError(response);
  return response.json();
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
    await send("POST", "/api/v1/admin/products", JSON.stringify(form), true)
  );
}

export async function updateProduct(
  id: string,
  form: Partial<ProductForm>
): Promise<AdminProduct> {
  return AdminProductSchema.parse(
    await send(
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
  const payload = await send(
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
    await send(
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
  reason: string;
}): Promise<OperationsSettings> {
  return OperationsSettingsSchema.parse(
    await send(
      "PATCH",
      "/api/v1/settings/operations",
      JSON.stringify(change),
      true
    )
  );
}
