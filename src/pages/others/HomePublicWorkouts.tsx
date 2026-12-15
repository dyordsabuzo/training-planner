import { useCallback, useContext, useMemo, useState } from "react";
import AuthContext from "../../context/AuthContext";
import SourceDataContext from "../../context/SourceDataContext";
import { CatalogItem, PublicCatalog } from "../landing/PublicCatalog";
import { PublicPreviewSheet } from "../landing/PublicPreviewSheet";

// Home dashboard: the same public plans and sessions as the landing page, on
// a matching gradient panel. The catalog hides itself when there's nothing.
// Items the user can already open in the active org are left out: its own
// (as far as this user can read them), and ones linked or copied into it.
export const HomePublicWorkouts = () => {
  const [preview, setPreview] = useState<CatalogItem | null>(null);
  const { activeOrgId } = useContext(AuthContext);
  const { sourceData } = useContext(SourceDataContext);

  const owned = useMemo(() => {
    const keys = new Set<string>();
    (["plans", "sessions"] as const).forEach((db) =>
      Object.values((sourceData as any)?.[db] ?? {}).forEach((e: any) => {
        if (e?.linked) keys.add(`${e.linked.orgId}/${db}/${e.linked.srcId}`);
        else {
          if (e?.id && activeOrgId) keys.add(`${activeOrgId}/${db}/${e.id}`);
          if (e?.source?.orgId) keys.add(`${e.source.orgId}/${db}/${e.source.id}`);
        }
      })
    );
    return keys;
  }, [sourceData, activeOrgId]);

  const exclude = useCallback(
    (item: CatalogItem) => owned.has(`${item.orgId}/${item.collection}/${item.id}`),
    [owned]
  );

  return (
    <>
      <div className="rounded-2xl p-4 bg-gradient-to-br from-primary to-primary-400 shadow-lg shadow-primary/30 empty:hidden">
        <PublicCatalog onOpen={setPreview} exclude={exclude} />
      </div>
      {preview && <PublicPreviewSheet item={preview} onClose={() => setPreview(null)} />}
    </>
  );
};
