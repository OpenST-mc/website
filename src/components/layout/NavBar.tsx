import type { SessionUser } from "../../lib/contracts/types";

interface NavBarProps {
  user: SessionUser | null;
  isAdmin: boolean;
  onLogin: () => void;
  onLogout: () => void;
  onOpenMenu: () => void;
}

/** Show archive navigation and session actions. */
export function NavBar({ user, isAdmin, onLogin, onLogout, onOpenMenu }: NavBarProps) {
  return (
    <nav className="flex h-16 shrink-0 items-center justify-between border-b border-white/5 bg-black/20 px-6 shadow-sm">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="打开筛选菜单"
          className="hover:text-brand -ml-2 p-2 text-gray-400 transition-colors md:hidden"
        >
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>
        <div className="text-brand text-xl font-bold tracking-tighter">
          <a href="https://github.com/OpenST-mc/website">OpenST档案馆</a>{" "}
          <span className="ml-1 hidden text-xs font-normal tracking-normal text-white/40 uppercase sm:inline">
            v4.5
          </span>
        </div>
      </div>

      <div className="flex items-center gap-6">
        <div className="flex items-center gap-3 border-l border-white/10 pl-6">
          {user ? (
            <>
              <div className="flex hidden flex-col items-end sm:flex">
                <span className="text-xs font-bold text-white">{user.name}</span>
                {isAdmin ? (
                  <span className="bg-brand/20 text-brand rounded px-1 text-[9px]">STAFF</span>
                ) : null}
              </div>
              {user.image ? (
                <img
                  src={user.image}
                  alt=""
                  className="h-8 w-8 rounded-full border border-white/10"
                />
              ) : null}
              <button
                type="button"
                onClick={onLogout}
                aria-label="退出登录"
                className="p-1 text-gray-500 hover:text-red-400"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                    strokeWidth="2"
                  />
                </svg>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onLogin}
              className={
                "rounded-full bg-white px-4 py-1.5 text-xs font-bold text-black " +
                "hover:bg-brand transition-colors"
              }
            >
              GitHub 登录
            </button>
          )}
        </div>
      </div>
    </nav>
  );
}
