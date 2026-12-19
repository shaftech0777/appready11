import { DocumentationContent } from '../components/DocumentationContent.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { PublicLayout } from '../layouts/PublicLayout.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';

export function DocumentationPage() {
  const { isAuthenticated, authMode } = useAuth();
  const useWorkspace = isAuthenticated || authMode === 'demo';

  if (useWorkspace) {
    return (
      <WorkspaceLayout breadcrumb="Documentation">
        <DocumentationContent />
      </WorkspaceLayout>
    );
  }

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12">
        <DocumentationContent />
      </div>
    </PublicLayout>
  );
}
