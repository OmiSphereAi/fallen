import type { SignalDef } from '../core/types';

export const SIGNALS: Record<string, SignalDef> = {
  smoke: {
    id: 'smoke',
    label: 'Smoke Column',
    description: 'Visible for miles. Attracts labor and foragers — and attention.',
    cost: { wood: 2 },
    biasSkills: ['laborer', 'forager', 'woodsman'],
    recruitChance: 0.72,
    threatChance: 0.18,
    hoursActive: 8,
    color: '#888888',
  },
  trail: {
    id: 'trail',
    label: 'Marked Trail',
    description: 'Subtle path markers and a food cache. Favors scouts and woodsmen.',
    cost: { wood: 1, food: 2 },
    biasSkills: ['scout', 'woodsman', 'hunter'],
    recruitChance: 0.62,
    threatChance: 0.12,
    hoursActive: 10,
    color: '#6b8f71',
  },
  tool_post: {
    id: 'tool_post',
    label: 'Tool Post',
    description: 'Display scavenged tools. Draws carpenters and crafters.',
    cost: { wood: 1, tools: 1 },
    biasSkills: ['carpenter', 'crafter', 'stonemason'],
    recruitChance: 0.58,
    threatChance: 0.22,
    hoursActive: 12,
    color: '#b08968',
  },
  lamp: {
    id: 'lamp',
    label: 'Quiet Lamp',
    description: 'Soft light along the ruin. Safer, rarer. May draw a healer.',
    cost: { wood: 2, food: 1, tools: 1 },
    biasSkills: ['healer', 'scholar', 'forager'],
    recruitChance: 0.48,
    threatChance: 0.06,
    hoursActive: 14,
    color: '#e8d5a3',
  },
};

export const SIGNAL_ORDER = ['smoke', 'trail', 'tool_post', 'lamp'] as const;
