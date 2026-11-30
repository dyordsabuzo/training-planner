import React, { ReactNode, useContext, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import dayjs from "dayjs";
import { faPlay, faShareNodes } from "@fortawesome/free-solid-svg-icons";
import SourceDataContext from "../context/SourceDataContext";
import AuthContext from "../context/AuthContext";
import { SessionForm } from "../forms/SessionForm";
import { sortObject, toStringArray, SourceDbReferences } from "../common/utils";
import BaseListing from "./BaseListing";
import { ManageListHeader } from "./ManageListHeader";
import { EmptyState } from "./EmptyState";
import { EntityCard, summaryLine } from "./EntityCard";
import { LoadMore } from "./LoadMore";
import { useLoadMore } from "../common/useLoadMore";
import { isListed } from "../common/sharing";
import { EntityActions, ActionsVariant, plural, sharingNotes } from "./EntityActions";
import { SECTION_ICONS } from "./ManageHero";
import { countListed } from "./setupSummary";
import { DateTile, FOCUS, SectionLabel } from "../pages/others/AgendaRow";
import { cloneSession } from "./cloneEntity";
import { usePublicPlanActions } from "./PublicPlanActions";
import { sessionUnitNames } from "../pages/resolveSessionSupersets";

import { DataTable, DataTableColumn, Badge, Button, Modal } from "@dyordsabuzo/ui-components";
import {
  buildRelationshipGraph,
  getDirectReferencers,
  nodeId,
} from "./buildRelationshipGraph";

type Props = {
  viewMode?: "card" | "table";
  headerTrailing?: ReactNode;
};

type SessionRow = {
  key: string;
  session: any;
  usageCount: number;
};

const columns: DataTableColumn<SessionRow>[] = [
  { key: "name", header: "Name", render: (row) => <span className="font-bold">{row.key}</span> },
  {
    key: "groups",
    header: "Groups",
    render: (row) => {
      const supersets = sessionUnitNames(row.session);
      return supersets.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {supersets.map((s, i) => (
            <Badge key={`${s}-${i}`} variant="neutral">{s}</Badge>
          ))}
        </div>
      ) : (
        <span className="text-text-muted-light dark:text-text-muted-dark italic">None</span>
      );
    },
  },
  {
    key: "tags",
    header: "Tags",
    render: (row) => {
      const tags = toStringArray(row.session.tags);
      return tags.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {tags.map((t) => (
            <Badge key={t} variant="primary">{t}</Badge>
          ))}
        </div>
      ) : (
        <span className="text-text-muted-light dark:text-text-muted-dark italic">None</span>
      );
    },
  },
  {
    key: "usage",
    header: "Used by",
    render: (row) =>
      row.usageCount > 0 ? `${row.usageCount} plan${row.usageCount === 1 ? "" : "s"}` : "—",
  },
];

const PAGE_SIZE = 12;

type Kind = "Supersets" | "Groups" | "Mixed";
const KINDS: (Kind | "All")[] = ["All", "Supersets", "Groups", "Mixed"];
// Card note for how a session is built.
const KIND_NOTE: Record<Kind, string> = { Supersets: "Superset-based", Groups: "Group-based", Mixed: "Mixed" };

export const SessionListing = ({ viewMode = "card", headerTrailing }: Props) => {
  const [formData, setFormData] = useState<any>({});
  const [formType, setFormType] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<Kind | "All">("All");
  const { limit, loadMore, showAll } = useLoadMore(PAGE_SIZE, `${search}|${kind}`);
  const [shareDialog, setShareDialog] = useState<{
    session: any;
    step: "copied" | "failed";
  } | null>(null);

  const navigate = useNavigate();
  const sourceDataContext = useContext(SourceDataContext);
  const { actionsFor: publicActionsFor, dialog: publicDialog } = usePublicPlanActions("session");
  const sourceData: any = sourceDataContext.sourceData;

  const sessions = sortObject(sourceData.sessions ?? {});
  const entries = useMemo(
    () =>
      Object.entries(sessions).filter(
        ([key, value]) => isListed(value) && key.toLowerCase().includes(search.toLowerCase())
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessions, search]
  );

  const graph = useMemo(() => buildRelationshipGraph(sourceData), [sourceData]);

  const allRows: SessionRow[] = entries.map(([key, value]) => ({
    key,
    session: value,
    usageCount: getDirectReferencers(nodeId("session", key), graph.edges).length,
  }));

  // Sessions are laid out by when they run; the filter narrows them by what
  // they're built from.
  const unitKind = ({ session }: SessionRow): Kind => {
    const hasSupersets = toStringArray(session.supersets).length > 0;
    const hasGroups = (session.groups?.length ?? 0) > 0;
    if (hasSupersets && hasGroups) return "Mixed";
    return hasGroups ? "Groups" : "Supersets";
  };
  const kindCounts = Object.fromEntries(
    KINDS.map((k) => [k, k === "All" ? allRows.length : allRows.filter((row) => unitKind(row) === k).length])
  ) as Record<Kind | "All", number>;
  const filtered = kind === "All" ? allRows : allRows.filter((row) => unitKind(row) === kind);

  // Upcoming soonest first (today included), past newest first, undated
  // by name. Dates are YYYY-MM-DD, so string compare works.
  const today = dayjs().format("YYYY-MM-DD");
  const dateOf = (row: SessionRow): string => row.session.date ?? "";
  const grouped = [
    {
      title: "Upcoming",
      rows: filtered.filter((row) => dateOf(row) >= today).sort((a, b) => dateOf(a).localeCompare(dateOf(b))),
    },
    {
      title: "Past",
      rows: filtered
        .filter((row) => dateOf(row) && dateOf(row) < today)
        .sort((a, b) => dateOf(b).localeCompare(dateOf(a))),
    },
    { title: "Undated", rows: filtered.filter((row) => !dateOf(row)) },
  ];
  const rows = grouped.flatMap((section) => section.rows);
  // Paging runs across sections in order, so earlier ones fill first.
  let offset = 0;
  const sections = grouped
    .filter((section) => section.rows.length > 0)
    .map((section) => {
      const shown = section.rows.slice(0, Math.max(0, limit - offset));
      offset += section.rows.length;
      return { title: section.title, count: section.rows.length, rows: shown };
    })
    .filter((section) => section.rows.length > 0);

  // Linked items are read-only (their ⋮ menu has Details).
  const openSession = (session: any) => {
    if (session.linked) return;
    setFormData({ ...session, supersets: toStringArray(session.supersets) });
    setFormType("edit");
  };

  const { activeOrgId } = useContext(AuthContext);
  const shareUrl = (session: any) =>
    `${window.location.origin}/training-planner/share/${activeOrgId}/${session.id}`;

  const copyLink = async (session: any) => {
    try {
      await navigator.clipboard.writeText(shareUrl(session));
      setShareDialog({ session, step: "copied" });
    } catch {
      setShareDialog({ session, step: "failed" });
    }
  };

  const renderActions = ({ session, usageCount }: SessionRow, variant?: ActionsVariant) => (
    <EntityActions
      variant={variant}
      sharing={{ db: SourceDbReferences.SESSIONS, entity: session }}
      onEdit={() => openSession(session)}
      onClone={() => {
        setFormData(cloneSession(session));
        setFormType("add");
      }}
      onDelete={() => sourceDataContext.deleteSession(session)}
      deleteImpactMessage={
        usageCount > 0
          ? `This session is used by ${usageCount} plan${usageCount === 1 ? "" : "s"}. Deleting it will leave those references broken. This can't be undone.`
          : undefined
      }
      extraActions={[
        {
          label: "Simulate",
          icon: faPlay,
          onClick: () =>
            navigate(`/training-planner/manage/simulate/${encodeURIComponent(session.name)}`),
        },
        // Links made before public links existed; they keep working.
        ...(session.isShareable && session.id
          ? [{ label: "Copy share link", icon: faShareNodes, onClick: () => copyLink(session) }]
          : []),
        ...publicActionsFor(session),
      ]}
    />
  );

  return (
    <BaseListing>
      <ManageListHeader
        title="Sessions"
        count={countListed(sessions)}
        addLabel="Add Session"
        searchPlaceholder="Search sessions..."
        search={search}
        onSearchChange={setSearch}
        trailing={headerTrailing}
        onAdd={() => {
          setFormData({});
          setFormType("add");
        }}
      />

      {allRows.length > 0 && (
        <div role="group" aria-label="Filter by build" className="flex flex-wrap gap-2 mb-4">
          {KINDS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => setKind(option)}
              className={`min-h-11 px-3 rounded-full text-sm border ${FOCUS} ${
                kind === option
                  ? "bg-primary text-white border-primary"
                  : "border-gray-300 dark:border-gray-600 hover:text-primary dark:hover:text-primary-300"
              }`}
            >
              {option} ({kindCounts[option]})
            </button>
          ))}
        </div>
      )}

      {rows.length === 0 && (
        <EmptyState
          message={
            search
              ? "No sessions match your search."
              : kind !== "All"
              ? "No sessions of this kind."
              : "No sessions yet. Add your first session to get started."
          }
        />
      )}

      {sections.map((section, index) => (
        <section
          key={section.title}
          className={`flex flex-col gap-3 ${
            index > 0 ? "mt-6 pt-6 border-t border-gray-200 dark:border-gray-700" : ""
          }`}
        >
          <SectionLabel>
            {section.title} ({section.count})
          </SectionLabel>
          {viewMode === "table" ? (
            <DataTable
              columns={[
                ...columns,
                { key: "actions", header: "Actions", render: (row) => renderActions(row, "menu") },
              ]}
              rows={section.rows}
              getRowKey={(row) => row.key}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
              {section.rows.map((row) => {
                const { key, session, usageCount } = row;
                return (
                <EntityCard
                  key={key}
                  title={key}
                  icon={SECTION_ICONS.Sessions}
                  tile={session.date ? <DateTile date={session.date} /> : undefined}
                  summary={summaryLine([
                    KIND_NOTE[unitKind(row)],
                    ...sharingNotes(session),
                    plural(sessionUnitNames(session).length, "group"),
                    usageCount > 0 && plural(usageCount, "plan"),
                    ...toStringArray(session.tags),
                  ])}
                  tags={session.tags}
                  unused={usageCount === 0}
                  onOpen={() => openSession(session)}
                  actions={renderActions(row, "row")}
                />
                );
              })}
            </div>
          )}
        </section>
      ))}

      <LoadMore shown={limit} total={rows.length} onLoadMore={loadMore} onShowAll={showAll} />

      {formType && (
        <SessionForm
          key={`${formType}-${formData?.id ?? formData?.name ?? "new"}`}
          data={formData}
          type={formType}
          closeForm={() => setFormType("")}
        />
      )}

      {shareDialog && (
        <Modal
          title="Share session"
          isOpen={true}
          onClose={() => setShareDialog(null)}
        >
          <div className="flex flex-col gap-4">
            <span className="text-sm text-text-light dark:text-text-dark">
              {shareDialog.step === "copied" && "Shareable link copied to clipboard."}
              {shareDialog.step === "failed" &&
                "Couldn't copy automatically. Copy the link below."}
            </span>
            <span className="text-sm break-all text-text-muted-light dark:text-text-muted-dark">
              {shareUrl(shareDialog.session)}
            </span>
            <div className="flex gap-2">
              <Button label="Close" className="flex-1" onClick={() => setShareDialog(null)} />
            </div>
          </div>
        </Modal>
      )}
      {publicDialog}
    </BaseListing>
  );
};
