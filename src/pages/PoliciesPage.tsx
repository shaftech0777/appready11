import { PoliciesExplorerContent } from '../components/PoliciesExplorerContent.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { PublicLayout } from '../layouts/PublicLayout.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';

export function PoliciesPage() {
  const { isAuthenticated, authMode } = useAuth();
  const useWorkspace = isAuthenticated || authMode === 'demo';

  if (useWorkspace) {
    return (
      <WorkspaceLayout breadcrumb="Policies & Rules">
        <PoliciesExplorerContent />
      </WorkspaceLayout>
    );
  }

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12">
        <PoliciesExplorerContent />
      </div>
    </PublicLayout>
  );
}
