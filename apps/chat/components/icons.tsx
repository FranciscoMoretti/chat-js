import { Moon, Sun } from "@/components/app-icons";

export const ThemeIcon = ({ className }: { readonly className: string }) => (
  <>
    <Sun aria-hidden="true" className={`${className} dark:hidden`} />
    <Moon aria-hidden="true" className={`${className} hidden dark:block`} />
  </>
);
