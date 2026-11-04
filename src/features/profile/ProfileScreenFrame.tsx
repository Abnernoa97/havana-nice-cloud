import type { ReactNode } from 'react';

/** Same one profile dialog and content DOM; nested sections remain mounted by App. */
export default function ProfileScreenFrame({children}: {children: ReactNode}) {
  return (
    <section className="profileScreen galaxyProfileScreen" aria-label="Perfil y almacenamiento">
      <div className="profileContent galaxyProfileContent">
        {children}
      </div>
    </section>
  );
}
