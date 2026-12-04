import { Suspense } from "react";
import { PreviewApp } from "@/components/create-preview/preview-app";
import { DesignSystemProvider } from "@/vendor/shadcn-create/components/design-system-provider";

const CreatePreviewPage = () => (
  <Suspense>
    <DesignSystemProvider>
      <PreviewApp />
    </DesignSystemProvider>
  </Suspense>
);
export default CreatePreviewPage;
