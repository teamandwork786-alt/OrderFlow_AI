import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getCurrentUser, signOut } from "../model/api-client.js";
import { clearCart } from "./cart-store.js";
import { offlineController, rememberSignOutNotice } from "./offline.js";

export function useCurrentUser() {
  return useQuery({
    queryKey: ["current-user"],
    queryFn: getCurrentUser,
    retry: false,
    staleTime: 30_000
  });
}

export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async () => {
      // One last attempt to send queued work before the session ends.
      const notice = await offlineController.finishForSignOut();
      await signOut();
      return notice;
    },
    onSuccess: async (notice) => {
      rememberSignOutNotice(notice);
      await offlineController.wipe();
      clearCart();
      await queryClient.clear();
      navigate("/sign-in", { replace: true });
    }
  });
}
