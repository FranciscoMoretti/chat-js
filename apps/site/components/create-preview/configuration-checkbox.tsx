import { Checkbox } from "@/vendor/shadcn-create/styles/base-nova/ui/checkbox";

export const ConfigurationCheckbox = ({
  id,
  label,
  className,
  checked,
  disabled,
  onCheckedChange,
}: Readonly<{
  id: string;
  label: string;
  className: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}>) => (
  <Checkbox
    id={id}
    nativeButton
    render={<button aria-label={label} type="button" />}
    className={className}
    checked={checked}
    disabled={disabled}
    onClick={(event) => {
      // This control edits URL state directly. Base UI's hidden input does not
      // participate in the update.
      event.preventBaseUIHandler();
      onCheckedChange?.(!checked);
    }}
    onKeyDown={(event) => {
      if (event.key === " ") {
        event.preventDefault();
        if (!event.repeat) {
          event.currentTarget.click();
        }
      }
    }}
  />
);
