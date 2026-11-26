import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { RouteMap } from "./RouteMap";

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link to="/" className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-lg bg-primary font-display text-sm font-bold text-accent">
            SR
          </span>
          <span className="font-display font-semibold">Sin Retorno Vacío</span>
        </Link>
        <div className="mx-auto w-full max-w-md flex-1 py-12">
          <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-muted-foreground">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
      <div className="hidden p-4 lg:block">
        <RouteMap progress={78} className="h-full" compact />
      </div>
    </div>
  );
}
