/** Choose the app's colours: light, dark or the system's, and an accent colour. */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { ACCENTS, swatchStyle } from "@/lib/accents";
import { type ThemePreference, useUiStore } from "@/store/uiStore";

const OPTIONS: { id: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { id: "system", label: "System", Icon: Monitor },
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
];

const item = "menu-item py-1.5 text-sm";

export function ThemeMenu({ className = "btn-ghost", iconClassName = "h-4 w-4" }) {
  const preference = useUiStore((s) => s.themePreference);
  const colorMode = useUiStore((s) => s.colorMode);
  const setPreference = useUiStore((s) => s.setThemePreference);
  const accent = useUiStore((s) => s.accent);
  const setAccent = useUiStore((s) => s.setAccent);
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
        <Menu.Content align="end" sideOffset={6} className="card z-50 w-60 p-1.5 shadow-lift">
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
          <Menu.Separator className="my-1.5 h-px bg-slate-200 dark:bg-white/10" />
          <Menu.Label className="px-3 py-1 text-xs font-semibold text-slate-500">
            Accent colour
          </Menu.Label>
          <Menu.RadioGroup
            value={accent}
            onValueChange={setAccent}
            className="grid grid-cols-4 gap-1 px-2 pb-1.5 pt-1"
          >
            {ACCENTS.map((a) => (
              <Menu.RadioItem
                key={a.id}
                value={a.id}
                aria-label={a.label}
                title={a.label}
                onSelect={(e) => e.preventDefault()}
                className="group flex cursor-pointer justify-center rounded-xl p-1 outline-none data-[highlighted]:bg-slate-900/[0.06] dark:data-[highlighted]:bg-white/10"
              >
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white shadow-sm group-data-[state=checked]:ring-2 group-data-[state=checked]:ring-slate-900 group-data-[state=checked]:ring-offset-2 group-data-[state=checked]:ring-offset-white dark:group-data-[state=checked]:ring-white dark:group-data-[state=checked]:ring-offset-slate-900"
                  style={swatchStyle(a)}
                >
                  <Menu.ItemIndicator>
                    <Check className="h-4 w-4" />
                  </Menu.ItemIndicator>
                </span>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
