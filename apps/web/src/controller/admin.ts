import { useRef } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import {
  createProduct,
  fetchAdminProducts,
  fetchEmailOutbox,
  fetchOfflineConflicts,
  reviewOfflineConflict,
  updateOfflineDispatchOverride,
  fetchSettings,
  updateProduct,
  updateAdminStaffMode,
  updateProductImage,
  updateSettings,
  uploadProductImages,
  type ProductForm
} from "../model/admin-api.js";

export function useEmailOutbox(page: number) {
  return useQuery({
    queryKey: ["email-outbox", page],
    queryFn: () => fetchEmailOutbox(page),
    placeholderData: keepPreviousData,
    retry: false
  });
}

export function useAdminProducts(page: number) {
  return useQuery({
    queryKey: ["admin-products", page],
    queryFn: () => fetchAdminProducts(page),
    placeholderData: keepPreviousData,
    retry: false
  });
}

/** Catalogue edits change what the storefront lists, so both caches refresh. */
function useCatalogueMutation<TInput>(
  run: (input: TInput) => Promise<unknown>
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["admin-products"] }),
        client.invalidateQueries({ queryKey: ["products"] })
      ]);
    }
  });
}

export function useCreateProduct() {
  return useCatalogueMutation((form: ProductForm) => createProduct(form));
}

export function useUpdateProduct() {
  return useCatalogueMutation(
    (input: { id: string; form: Partial<ProductForm> }) =>
      updateProduct(input.id, input.form)
  );
}

export function useUploadImages() {
  return useCatalogueMutation((input: { id: string; files: File[] }) =>
    uploadProductImages(input.id, input.files)
  );
}

export function useUpdateImage() {
  return useCatalogueMutation(
    (input: {
      id: string;
      imageId: string;
      change: { is_active?: boolean; sort_order?: number };
    }) => updateProductImage(input.id, input.imageId, input.change)
  );
}

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: fetchSettings,
    retry: false
  });
}

export function useUpdateSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateSettings,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["settings"] }),
        client.invalidateQueries({ queryKey: ["products"] })
      ]);
    }
  });
}

/** The Admin staff-mode switch also changes what /me reports for Admins. */
export function useUpdateAdminStaffMode() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateAdminStaffMode,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["settings"] }),
        client.invalidateQueries({ queryKey: ["current-user"] })
      ]);
    }
  });
}

/**
 * The Owner's offline dispatch override. The request id is kept until the
 * change succeeds, so a double click or a retry changes and audits it once.
 */
export function useUpdateOfflineOverride() {
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: (change: { enabled: boolean; reason: string }) =>
      updateOfflineDispatchOverride({
        request_id: requestId.current,
        ...change
      }),
    onSuccess: async () => {
      requestId.current = crypto.randomUUID();
      await Promise.all([
        client.invalidateQueries({ queryKey: ["settings"] }),
        client.invalidateQueries({ queryKey: ["current-user"] })
      ]);
    }
  });
}

export function useOfflineConflicts(
  status: "open" | "reviewed" | "all",
  page: number
) {
  return useQuery({
    queryKey: ["offline-conflicts", status, page],
    queryFn: () => fetchOfflineConflicts(status, page),
    placeholderData: keepPreviousData,
    retry: false
  });
}

export function useReviewConflict() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => reviewOfflineConflict(id),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["offline-conflicts"] }),
        client.invalidateQueries({ queryKey: ["attention"] }),
        client.invalidateQueries({ queryKey: ["staff-orders"] })
      ]);
    }
  });
}
