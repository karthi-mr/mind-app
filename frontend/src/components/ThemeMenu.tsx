/** Choose the app's colours: follow the system, or always light or dark. */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { type ThemePreference, useUiStore } from "@/store/uiStore";

const OPTIONS: { id: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { id: "system", label: "System", Icon: Monitor },
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
];

const item =
  "flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-sm outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800";

export function ThemeMenu({ className = "btn-ghost", iconClassName = "h-4 w-4" }) {
  const preference = useUiStore((s) => s.themePreference);
  const colorMode = useUiStore((s) => s.colorMode);
  const setPreference = useUiStore((s) => s.setThemePreference);
  const current = OPTIONS.find((o) => o.id === preference) ?? OPTIONS[0]!;
  const TriggerIcon = preference === "system" ? Monitor : colorMode === "dark" ? Moon : Sun;

  return (
    <Menu.Root>
      <Menu.Trigger
        className={className}
        aria-label={`Theme: ${current.label}`}
        title={`Theme: ${current.label}`}
      >
        <TriggerIcon className={iconClassName} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} className="card z-50 min-w-40 p-1 shadow-lg">
          <Menu.Label className="px-3 py-1 text-xs font-semibold text-slate-500">Theme</Menu.Label>
          <Menu.RadioGroup
            value={preference}
            onValueChange={(v) => setPreference(v as ThemePreference)}
          >
            {OPTIONS.map(({ id, label, Icon }) => (
              <Menu.RadioItem key={id} value={id} className={item}>
                <Icon className="h-4 w-4" />
                <span className="flex-1">{label}</span>
                <Menu.ItemIndicator>
                  <Check className="h-4 w-4" />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
