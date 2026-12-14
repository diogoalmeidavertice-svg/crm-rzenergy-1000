import { cn } from "@/lib/utils";

export function RZLogo({ className }: { className?: string }) {
  return (
    <>
      <img src="/brand/rzenergy-logo.png" alt="RZEnergy - Soluções de Energia" className={cn("logo-light w-auto", className)} />
      <img src="/brand/rzenergy-logo-dark.png" alt="RZEnergy - Soluções de Energia" className={cn("logo-dark w-auto", className)} />
    </>
  );
}

export function IberdrolaSeal({ className }: { className?: string }) {
  return (
    <img
      src="/brand/iberdrola.png"
      alt="Colaborador Oficial Iberdrola"
      className={cn("w-auto rounded-md", className)}
    />
  );
}
