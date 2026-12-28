import React from 'react';
import type { OrbitMemberInfo } from '../types';
import { DoruletLogo } from './DoruletLogo';

export function getInitials(name: string): string {
  const parts = (name || 'D').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'D';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

interface UserAvatarProps {
  name: string;
  avatar?: string;
  color?: string;
  size?: number;
  ring?: boolean;
  className?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  avatar = '',
  color = '#F2B84B',
  size = 36,
  ring = false,
  className = '',
}) => {
  const initials = getInitials(name);
  return (
    <span
      className={`doru-avatar ${ring ? 'has-doru-ring' : ''} ${className}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        fontSize: `${Math.max(10, Math.round(size * 0.36))}px`,
        background: avatar ? undefined : `linear-gradient(135deg, ${color}, #E87A5D)`,
      }}
    >
      {avatar ? (
        <img src={avatar} alt={name} className="doru-avatar-img" />
      ) : (
        <span className="doru-avatar-initials">{initials}</span>
      )}
    </span>
  );
};

interface OrbitAvatarClusterProps {
  isPersonal?: boolean;
  selfUser?: { display_name: string; avatar: string; avatar_color: string };
  members?: OrbitMemberInfo[];
  size?: number;
}

/**
 * Life360-inspired 48x48 avatar cluster:
 * - Mi Álbum (Solo): user avatar + mini 8-point Dorulet star badge
 * - 2 members (Pareja): 2 overlapping circular avatars
 * - 3+ members (Amigos/Familia/Trabajo): mosaic of 2–3 avatars + circular +N badge
 */
export const OrbitAvatarCluster: React.FC<OrbitAvatarClusterProps> = ({
  isPersonal = false,
  selfUser,
  members = [],
}) => {
  if (isPersonal && selfUser) {
    return (
      <div className="orbit-cluster orbit-cluster-solo">
        <UserAvatar
          name={selfUser.display_name}
          avatar={selfUser.avatar}
          color={selfUser.avatar_color}
          size={44}
        />
        <span className="orbit-cluster-star-badge" aria-hidden="true">
          <DoruletLogo size={14} mode="static" />
        </span>
      </div>
    );
  }

  if (members.length <= 1) {
    const first = members[0] || {
      display_name: selfUser?.display_name || 'Dorulet',
      avatar: selfUser?.avatar || '',
      avatar_color: selfUser?.avatar_color || '#F2B84B',
    };
    return (
      <div className="orbit-cluster orbit-cluster-single">
        <UserAvatar
          name={first.display_name}
          avatar={first.avatar}
          color={first.avatar_color}
          size={44}
        />
      </div>
    );
  }

  if (members.length === 2) {
    return (
      <div className="orbit-cluster orbit-cluster-duo">
        <UserAvatar
          name={members[0].display_name}
          avatar={members[0].avatar}
          color={members[0].avatar_color}
          size={30}
          className="cluster-duo-left"
        />
        <UserAvatar
          name={members[1].display_name}
          avatar={members[1].avatar}
          color={members[1].avatar_color}
          size={30}
          className="cluster-duo-right"
        />
      </div>
    );
  }

  const shown = members.slice(0, 3);
  const extra = Math.max(0, members.length - 3);
  return (
    <div className="orbit-cluster orbit-cluster-group">
      {shown.map((m, idx) => (
        <UserAvatar
          key={m.user_id}
          name={m.display_name}
          avatar={m.avatar}
          color={m.avatar_color}
          size={24}
          className={`cluster-tri-${idx}`}
        />
      ))}
      {extra > 0 && <span className="orbit-cluster-extra tabular">+{extra}</span>}
    </div>
  );
};
