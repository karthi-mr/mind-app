import { QueryClientProvider } from "@tanstack/react-query";
import * as Tooltip from "@radix-ui/react-tooltip";
import { useState } from "react";
import { BrowserRouter } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Toaster } from "@/components/Toaster";
import { CommandPalette } from "@/features/palette/CommandPalette";
import { createQueryClient } from "./queryClient";
import { routerFuture } from "./routerFuture";
import { AppRoutes } from "./routes";

export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <Tooltip.Provider delayDuration={300}>
          <BrowserRouter future={routerFuture}>
            <AppRoutes />
            <CommandPalette />
            <Toaster />
          </BrowserRouter>
        </Tooltip.Provider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
