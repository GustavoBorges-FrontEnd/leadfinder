"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

const FLASH: Record<string, { param: string; value: string; message: string }> = {
  verificado: { param: "verificado", value: "1", message: "E-mail confirmado. Sua conta está ativa!" },
  senha: { param: "senha", value: "redefinida", message: "Senha redefinida com sucesso." },
};

/** Mostra um toast de sucesso a partir de um parâmetro da URL e limpa a URL em seguida. */
export function FlashToast() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const shown = useRef(false);

  useEffect(() => {
    if (shown.current) return;
    const hit = Object.values(FLASH).find((f) => params.get(f.param) === f.value);
    if (!hit) return;
    shown.current = true;
    toast.success(hit.message);
    const next = new URLSearchParams(params);
    next.delete(hit.param);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [params, pathname, router]);

  return null;
}
