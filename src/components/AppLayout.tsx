import { NavLink } from 'react-router-dom'
import { es } from '../i18n/es'
import { useAuth } from '../auth/useAuth'
import styles from './AppLayout.module.css'

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { player, isAuthenticated, isModerator, signOut } = useAuth()

  return (
    <div className={styles.layout}>
      {isAuthenticated && (
        <header className={styles.header}>
          <div className={styles.brand}>
            <span className={styles.brandTitle}>{es.app.title}</span>
            <span className={styles.brandSubtitle}>{es.app.subtitle}</span>
          </div>

          <nav className={styles.nav} aria-label={es.nav.ariaLabel}>
            <NavLink to="/lobby" className={({ isActive }) => (isActive ? styles.active : styles.link)}>
              {es.nav.lobby}
            </NavLink>
            <NavLink to="/profile" className={({ isActive }) => (isActive ? styles.active : styles.link)}>
              {es.nav.profile}
            </NavLink>
            <NavLink to="/matches" className={({ isActive }) => (isActive ? styles.active : styles.link)}>
              {es.nav.matches}
            </NavLink>
            <NavLink to="/shop" className={({ isActive }) => (isActive ? styles.active : styles.link)}>
              {es.nav.shop}
            </NavLink>
            <NavLink to="/inventory" className={({ isActive }) => (isActive ? styles.active : styles.link)}>
              {es.nav.inventory}
            </NavLink>
            {isModerator && (
              <NavLink to="/moderation" className={({ isActive }) => (isActive ? styles.active : styles.link)}>
                {es.nav.moderation}
              </NavLink>
            )}
          </nav>

          <div className={styles.session}>
            {player && <span className={styles.playerName}>{player.displayName}</span>}
            <button onClick={() => void signOut()} className={styles.logout}>
              {es.nav.logout}
            </button>
          </div>
        </header>
      )}

      <main className={styles.main}>{children}</main>
    </div>
  )
}