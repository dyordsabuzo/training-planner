import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  faRightFromBracket,
  faUserShield,
  faEye,
  faEyeSlash,
  faBuilding,
  faCheck,
  faPlus,
} from "@fortawesome/free-solid-svg-icons";
import { MENU_ITEM, MENU_ITEM_DANGER, MENU_PANEL } from "../others/menuStyles";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { ProfileIcon } from "./ProfileIcon";
import { getDisplayName } from "../../common/utils";

type Props = {
  email?: string | null;
  photoUrl?: string | null;
  firstName?: string;
  lastName?: string;
  isAdmin?: boolean;
  isRealAdmin?: boolean;
  // The platform admin; not affected by preview or impersonation.
  isSuperAdmin?: boolean;
  isPreviewingAsUser?: boolean;
  onTogglePreview?: () => void;
  showEmail?: boolean;
  menuAlign?: "left" | "right";
  // Shown only when the user belongs to more than one org.
  orgs?: { id: string; name: string }[];
  activeOrgId?: string;
  onSwitchOrg?: (orgId: string) => void;
  // Trainers: start another organisation.
  onNewOrg?: () => void;
};

export const ProfileMenu = ({
  email,
  photoUrl,
  firstName,
  lastName,
  isAdmin = false,
  isRealAdmin = false,
  isSuperAdmin = false,
  isPreviewingAsUser = false,
  onTogglePreview,
  showEmail = true,
  menuAlign = "left",
  orgs = [],
  activeOrgId,
  onSwitchOrg,
  onNewOrg,
}: Props) => {
  const displayName = getDisplayName(firstName, lastName, email ?? undefined);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={showEmail ? undefined : `Account menu for ${email ?? "user"}`}
        onClick={() => setIsOpen((open) => !open)}
        className={`min-h-11 flex items-center gap-2 rounded-xl
          hover:bg-gray-50 dark:hover:bg-gray-800
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary
          ${showEmail ? "flex-1 min-w-0 px-2" : "justify-center"}`}
      >
        <ProfileIcon
          photoUrl={photoUrl || undefined}
          label={email?.substring(0, 1)?.toUpperCase() || "U"}
        />
        {showEmail && (
          <span className="text-sm text-text-light dark:text-text-dark truncate">
            {displayName}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Account menu"
          className={`absolute z-30 bottom-full mb-2 w-56 ${MENU_PANEL} ${menuAlign === "right" ? "right-0" : "left-0"}`}
        >
          <Link
            to="/training-planner/profile"
            role="menuitem"
            onClick={() => setIsOpen(false)}
            className="block px-3 py-2 border-b border-gray-100 dark:border-gray-700
              hover:bg-primary-50 dark:hover:bg-primary-800/20
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
          >
            <div className="text-sm font-bold text-text-light dark:text-text-dark truncate">
              {displayName}
            </div>
            <div className="text-xs text-text-muted-light dark:text-text-muted-dark truncate">
              {email}
            </div>
          </Link>

          {orgs.length > 1 && onSwitchOrg && (
            <div className="py-1 border-b border-gray-100 dark:border-gray-700" role="group" aria-label="Organisation">
              {orgs.map((org) => (
                <button
                  key={org.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={org.id === activeOrgId}
                  onClick={() => {
                    onSwitchOrg(org.id);
                    setIsOpen(false);
                  }}
                  className={MENU_ITEM}
                >
                  <span className="w-4 text-primary dark:text-primary-300">
                    {org.id === activeOrgId && <FontAwesomeIcon icon={faCheck} />}
                  </span>
                  <span className="truncate">{org.name}</span>
                </button>
              ))}
            </div>
          )}

          {onNewOrg && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onNewOrg();
                setIsOpen(false);
              }}
              className={MENU_ITEM}
            >
              <FontAwesomeIcon icon={faPlus} fixedWidth />
              New organisation
            </button>
          )}

          {isAdmin && (
            <Link
              to="/training-planner/admin"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className={MENU_ITEM}
            >
              <FontAwesomeIcon icon={faUserShield} fixedWidth />
              Admin
            </Link>
          )}

          {isSuperAdmin && (
            <Link
              to="/training-planner/platform"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className={MENU_ITEM}
            >
              <FontAwesomeIcon icon={faBuilding} fixedWidth />
              Platform
            </Link>
          )}

          {isRealAdmin && onTogglePreview && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onTogglePreview();
                setIsOpen(false);
              }}
              className={MENU_ITEM}
            >
              <FontAwesomeIcon icon={isPreviewingAsUser ? faEyeSlash : faEye} fixedWidth />
              {isPreviewingAsUser ? "Exit user preview" : "Preview as user"}
            </button>
          )}

          <Link
            to="/logout"
            role="menuitem"
            onClick={() => setIsOpen(false)}
            className={`${MENU_ITEM} ${MENU_ITEM_DANGER}`}
          >
            <FontAwesomeIcon icon={faRightFromBracket} fixedWidth />
            Log out
          </Link>
        </div>
      )}
    </div>
  );
};
