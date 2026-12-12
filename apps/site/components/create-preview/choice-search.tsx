import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/vendor/shadcn-create/styles/base-nova/ui/input-group";

export const ChoiceSearch = ({
  className,
  ...props
}: ComponentProps<typeof InputGroupInput>) => (
  <InputGroup className={className}>
    <InputGroupInput {...props} />
    <InputGroupAddon>
      <Search aria-hidden="true" />
    </InputGroupAddon>
  </InputGroup>
);
