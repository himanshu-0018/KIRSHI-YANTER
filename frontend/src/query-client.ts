// One QueryClient for the whole app; the provider in app/_layout.tsx uses
// this instance. Import it for cache calls outside components, for example
// queryClient.invalidateQueries or setQueryData in websocket or push
// handlers; inside components useQueryClient() returns this same instance.
import { QueryClient } from "@tanstack/react-query";

/** Mobile-friendly defaults.
 *
 *  Without these, every mount/focus re-fetched every list, which is the main
 *  reason the app felt slow on weaker phones. Data is now considered fresh for
 *  30s, failures retry once instead of three times (a flaky rural connection
 *  used to block a screen for seconds), and returning to the app doesn't
 *  refetch the whole tree - screens that poll keep their own intervals. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
      retryDelay: 600,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: { retry: 0 },
  },
});
