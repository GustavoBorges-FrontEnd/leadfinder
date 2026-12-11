"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-24 text-center">
      <h2 className="text-xl font-bold">Algo deu errado</h2>
      <p className="text-sm text-muted-foreground">
        Não foi possível carregar esta página. Tente novamente; se o problema continuar, fale com o suporte
        {error.digest ? ` informando o código ${error.digest}` : ""}.
      </p>
      <Button onClick={reset} variant="outline">
        <RotateCcw /> Tentar novamente
      </Button>
    </div>
  );
}
