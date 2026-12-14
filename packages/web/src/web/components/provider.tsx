import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "./theme";
import { FeedbackProvider } from "./feedback";

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (err) => {
      const code = (err as { code?: string })?.code;
      if (code === "UNAUTHORIZED") void queryClient.invalidateQueries({ queryKey: [["session"]] });
    },
  }),
  defaultOptions: {
    queries: {
      // Atualização automática: alterações de outros utilizadores aparecem em poucos segundos.
      refetchInterval: 5_000,
      refetchOnWindowFocus: true,
      staleTime: 2_000,
      retry: (count, err) => (err as { code?: string })?.code !== "UNAUTHORIZED" && count < 2,
    },
  },
});

interface ProviderProps {
  children: React.ReactNode;
}

export function Provider({ children }: ProviderProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <FeedbackProvider>{children}</FeedbackProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
