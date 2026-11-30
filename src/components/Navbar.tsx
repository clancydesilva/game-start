import React from 'react';
import type { PageView } from '../types';
import { sfx } from '../utils/sfx';

interface NavbarProps {
  currentPage: PageView;
  onNavigate: (page: PageView) => void;
  sfxEnabled: boolean;
  onToggleSfx: () => void;
  crtEnabled: boolean;
  onToggleCrt: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentPage,
  onNavigate,
  sfxEnabled,
  onToggleSfx,
  crtEnabled,
  onToggleCrt
}) => {
  const navItems: { id: PageView; label: string; icon: string }[] = [
    { id: 'projects', label: 'TETRIS PROJECTS', icon: '[#]' },
    { id: 'idealab', label: 'IDEA LAB', icon: '[*]' },
    { id: 'docs', label: 'NPM & DOCS', icon: '[>]' }
  ];

  return (
    <header className="arcade-navbar" role="banner">
      {/* Top Centerpiece: Large Centered Name */}
      <div className="navbar-hero-centerpiece">
        <div className="navbar-top-controls left" />

        <div className="navbar-name-group">
          <h1 className="arcade-large-name">CLANCY DESILVA</h1>
          <p className="arcade-subtitle">
            SOFTWARE ENGINEER // RETRO ARCADE PORTFOLIO
          </p>
        </div>

        <div className="navbar-top-controls right">
          <div className="navbar-toggles">
            <button
              type="button"
              className={`retro-toggle-btn ${sfxEnabled ? 'active' : ''}`}
              onClick={onToggleSfx}
              title="Toggle Arcade Sound Effects"
            >
              SFX: {sfxEnabled ? 'ON' : 'MUTE'}
            </button>
            <button
              type="button"
              className={`retro-toggle-btn ${crtEnabled ? 'active' : ''}`}
              onClick={onToggleCrt}
              title="Toggle Retro CRT Scanlines"
            >
              CRT: {crtEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </div>

      {/* Arcade Tabs Navigation */}
      <nav className="navbar-nav-tabs" aria-label="Arcade Navigation">
        {navItems.map((item) => {
          const isActive = currentPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-tab-btn ${isActive ? 'is-active' : ''}`}
              onClick={() => {
                if (!isActive) {
                  sfx.playRotate();
                  onNavigate(item.id);
                }
              }}
            >
              <span className="nav-tab-icon">{item.icon}</span>
              <span className="nav-tab-label">{item.label}</span>
              {isActive && <span className="nav-active-pip">▲</span>}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
