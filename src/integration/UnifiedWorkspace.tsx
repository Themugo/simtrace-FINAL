import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import type { PlatformModule } from './moduleCatalog';

interface WorkspaceModule extends PlatformModule {
  enabled: boolean;
}

interface WorkspaceSnapshot {
  organizationId: string;
  planId: string;
  modules: WorkspaceModule[];
}

export function UnifiedWorkspace() {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api.platformWorkspace()
      .then((data) => {
        if (active) setSnapshot(data as WorkspaceSnapshot);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load the unified workspace.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  if (loading) {
    return <section aria-label="Unified Sentinel and SimTrace workspace" className="unified-workspace"><p>Loading your governed workspace…</p></section>;
  }

  if (error) {
    return <section aria-label="Unified Sentinel and SimTrace workspace" className="unified-workspace"><p role="alert">{error}</p></section>;
  }

  if (!snapshot) return null;

  return (
    <section aria-label="Unified Sentinel and SimTrace workspace" className="unified-workspace">
      <div className="unified-workspace__header">
        <div>
          <span className="unified-workspace__eyebrow">UNIFIED INTELLIGENCE PLATFORM</span>
          <h1>Sentinel + SimTrace</h1>
          <p>Modules shown here are resolved from the authenticated organization context and current entitlement snapshot.</p>
        </div>
        <span className="unified-workspace__status">Plan: {snapshot.planId}</span>
      </div>
      <div className="unified-workspace__grid">
        {snapshot.modules.map((module) => (
          <article key={module.id} className="unified-module-card" data-module-id={module.id} data-enabled={module.enabled}>
            <div className="unified-module-card__top">
              <span>{module.product}</span>
              <span>{module.enabled ? 'enabled' : 'not entitled'}</span>
            </div>
            <h2>{module.name}</h2>
            <p>{module.description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
