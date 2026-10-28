import type { CSSProperties, ReactNode } from "react";
import type { Metadata } from "next";
import { LiveSessionProvider } from "@/components/LiveSessionProvider";
import { AppShell } from "@/components/AppShell";
import { readAssistantConfig } from "@/lib/config";
import { enabledTabs } from "@/lib/tabs";
import "katex/dist/katex.min.css";
import "./globals.css";
import "./studio-command-center.css";

export function generateMetadata(): Metadata {
  const config = readAssistantConfig();
  return {
    title: config.name,
    description: `${config.name} private studio workspace`,
  };
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const config = readAssistantConfig();
  const style = { "--accent": config.accentColor } as CSSProperties;

  return (
    <html lang="en" style={style}>
      <body>
        <LiveSessionProvider assistantName={config.name} userName={config.userName}>
        <AppShell name={config.name} tabs={enabledTabs(config.tabs)}>
          {children}
        </AppShell>
        </LiveSessionProvider>
      </body>
    </html>
  );
}
