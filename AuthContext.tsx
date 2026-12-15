import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { AuthState, AuthUser } from '@/types';
import { supabase, supabaseReady } from '@/lib/supabase';
import {
  SUPER_ADMIN_EMAIL,
  getLocalAuthSession,
  signOutLocal,
} from '@/lib/localStore';
import { SESSION_TTL_MS } from '@/lib/security';

const AuthContext = createContext<AuthState>({
  user: null,
  session: null,
  expiresAt: null,
  loading: true,
  isSuperAdmin: false,
});

export const useAuth = () => useContext(AuthContext);

function mapSupabaseUser(
  sbUser: User,
  profile?: {
    role?: string | null;
    display_name?: string | null;
    avatar_url?: string | null;
    bio?: string | null;
  } | null,
): AuthUser {
  const email = sbUser.email ?? '';
  const meta = (sbUser.user_metadata ?? {}) as Record<string, unknown>;
  const metaName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (typeof meta.display_name === 'string' && meta.display_name) ||
    '';
  const metaAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    null;

  const isSuperAdmin =
    profile?.role === 'super_admin' ||
    (!profile && email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase());

  return {
    id: sbUser.id,
    email,
    displayName: profile?.display_name || metaName || email.split('@')[0] || 'Member',
    avatarUrl: profile?.avatar_url || metaAvatar,
    bio: profile?.bio ?? '',
    role: isSuperAdmin ? 'super_admin' : 'member',
  };
}

export function AuthProvider({
  children,
  onSessionExpired,
  onPasswordRecovery,
}: {
  children: ReactNode;
  onSessionExpired: () => void;
  onPasswordRecovery: () => void;
}) {
  const [state, setState] = useState<AuthState>({
    user: null,
    session: null,
    expiresAt: null,
    loading: true,
    isSuperAdmin: false,
  });

  const hydrateSupabaseSession = useCallback(
    async (session: Session | null) => {
      if (!session?.user) {
        setState({
          user: null,
          session: null,
          expiresAt: null,
          loading: false,
          isSuperAdmin: false,
        });
        return;
      }

      const expiresAt = session.expires_at
        ? session.expires_at * 1000
        : Date.now() + SESSION_TTL_MS;

      if (Date.now() >= expiresAt) {
        await supabase.auth.signOut().catch(() => {});
        setState({
          user: null,
          session: null,
          expiresAt: null,
          loading: false,
          isSuperAdmin: false,
        });
        onSessionExpired();
        return;
      }

      const { data: prof } = await supabase
        .from('profiles')
        .select('role, display_name, avatar_url, bio')
        .eq('id', session.user.id)
        .maybeSingle();

      const mapped = mapSupabaseUser(session.user, prof);
      setState({
        user: mapped,
        session,
        expiresAt,
        loading: false,
        isSuperAdmin: mapped.role === 'super_admin',
      });
    },
    [onSessionExpired],
  );

  const refreshLocalAuth = useCallback(() => {
    if (supabaseReady) {
      void supabase.auth.getSession().then(({ data }) => hydrateSupabaseSession(data.session));
      return;
    }
    const existing = getLocalAuthSession();
    if (!existing) {
      setState({
        user: null,
        session: null,
        expiresAt: null,
        loading: false,
        isSuperAdmin: false,
      });
      return;
    }
    setState({
      user: {
        id: existing.user.id,
        email: existing.user.email,
        displayName: existing.user.displayName,
        avatarUrl: existing.user.avatarUrl,
        bio: existing.user.bio,
        role: existing.user.role,
      },
      session: null,
      expiresAt: existing.expiresAt,
      loading: false,
      isSuperAdmin: existing.isSuperAdmin,
    });
  }, [hydrateSupabaseSession]);

  useEffect(() => {
    if (!supabaseReady) {
      refreshLocalAuth();
      return;
    }

    let cancelled = false;

    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) void hydrateSupabaseSession(data.session);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        onPasswordRecovery();
      }
      if (event === 'SIGNED_IN' && session?.user) {
        void supabase.rpc('log_sign_in').then(() => {}, () => {});
      }
      if (!cancelled) void hydrateSupabaseSession(session);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [refreshLocalAuth, hydrateSupabaseSession, onPasswordRecovery]);

  // Auto-logout when session expires
  useEffect(() => {
    if (!state.user || !state.expiresAt) return;

    const handleExpiry = async () => {
      if (supabaseReady) {
        const { data } = await supabase.auth.getSession();
        const refreshedExp = data.session?.expires_at ? data.session.expires_at * 1000 : 0;
        if (data.session && refreshedExp > Date.now()) {
          setState((prev) => ({
            ...prev,
            session: data.session,
            expiresAt: refreshedExp,
          }));
          return;
        }
        await supabase.auth.signOut().catch(() => {});
      } else {
        signOutLocal();
      }
      setState({
        user: null,
        session: null,
        expiresAt: null,
        loading: false,
        isSuperAdmin: false,
      });
      onSessionExpired();
    };

    const remaining = state.expiresAt - Date.now();
    if (remaining <= 0) {
      void handleExpiry();
      return;
    }

    const timeoutId = window.setTimeout(() => {
      void handleExpiry();
    }, Math.min(remaining, 2147483647));

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && state.expiresAt && Date.now() >= state.expiresAt) {
        void handleExpiry();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [state.user, state.expiresAt, onSessionExpired]);

  return (
    <AuthContext.Provider value={{ ...state, refreshLocalAuth }}>
      {children}
    </AuthContext.Provider>
  );
}
