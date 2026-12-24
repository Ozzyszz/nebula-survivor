import { AVATARS, DEFAULT_AVATAR_ID, createAvatarPreviews, requireAvatar, type AvatarId } from '../game/avatars';
import { DIFFICULTIES, type DifficultyId, type DifficultyDef } from '../game/difficulty';
import { WEAPON_DEFS, type WeaponId } from '../game/weapons';
import type { Upgrade } from '../game/upgrades';

export type HudWeapon = {
  id: WeaponId;
  level: number;
};

export type HudSnapshot = {
  hp: number;
  maxHp: number;
  xp: number;
  xpToNext: number;
  level: number;
  wave: number;
  kills: number;
  elapsed: number;
  threatsRemaining: number;
  dashFraction: number;
  dashReady: boolean;
  regionName: string;
  sanctuaryActive: number;
  sanctuaryTotal: number;
  dimensionName: string;
  dimensionAccent: string;
  weapons: HudWeapon[];
};

export type GameOverStats = {
  wave: number;
  kills: number;
  level: number;
  elapsed: number;
  difficultyName: string;
  regionName: string;
  sanctuaries: string;
};

function formatModifier(value: number): string {
  return `×${Number(value.toFixed(2))}`;
}

export class Hud {
  private readonly hpFill = this.getElement('#hp-fill');
  private readonly hpText = this.getElement('#hp-text');
  private readonly hpPanel = this.getElement('#hp-panel');
  private readonly xpFill = this.getElement('#xp-fill');
  private readonly xpText = this.getElement('#xp-text');
  private readonly levelValue = this.getElement('#level-value');
  private readonly waveValue = this.getElement('#wave-value');
  private readonly waveSub = this.getElement('#wave-sub');
  private readonly regionValue = this.getElement('#region-value');
  private readonly sanctuaryValue = this.getElement('#sanctuary-value');
  private readonly timerValue = this.getElement('#timer-value');
  private readonly killsValue = this.getElement('#kills-value');
  private readonly dashFill = this.getElement('#dash-fill');
  private readonly dashMeter = this.getElement('#dash-meter');
  private readonly weaponList = this.getElement('#weapon-list');
  private readonly banner = this.getElement('#banner');
  private readonly flash = this.getElement('#flash');
  private readonly damageVignette = this.getElement('#damage-vignette');

  private readonly upgradeOverlay = this.getElement('#upgrade-overlay');
  private readonly upgradeLevel = this.getElement('#upgrade-level');
  private readonly upgradeCards = this.getElement('#upgrade-cards');
  private readonly gameOverOverlay = this.getElement('#gameover-overlay');
  private readonly gameOverEyebrow = this.getElement('#gameover-eyebrow');
  private readonly gameOverStats = this.getElement('#gameover-stats');
  private readonly retryButton = this.getElement('#retry-button') as HTMLButtonElement;
  private readonly gameOverMenuButton = this.getElement('#gameover-menu-button') as HTMLButtonElement;
  private readonly pauseOverlay = this.getElement('#pause-overlay');
  private readonly resumeButton = this.getElement('#resume-button') as HTMLButtonElement;
  private readonly pauseMenuButton = this.getElement('#pause-menu-button') as HTMLButtonElement;
  private readonly hint = document.querySelector<HTMLElement>('#hint');
  private readonly dimensionPill = this.getElement('#dimension-pill');
  private readonly dimensionValue = this.getElement('#dimension-value');
  private readonly portalHint = this.getElement('#portal-hint');
  private readonly portalHintTitle = this.getElement('#portal-hint-title');
  private readonly portalHintSub = this.getElement('#portal-hint-sub');
  private readonly portalFlash = this.getElement('#portal-flash');

  private readonly menuOverlay = this.getElement('#menu-overlay');
  private readonly difficultyCards = this.getElement('#difficulty-cards');
  private readonly avatarCards = this.getElement('#avatar-cards');
  private readonly menuStartButton = this.getElement('#menu-start') as HTMLButtonElement;
  private readonly menuStartHint = document.querySelector<HTMLElement>('#menu-selected-label');

  private readonly cache = new Map<string, string>();
  private weaponKey = '';
  private selectedDifficulty: DifficultyId = 'deriva';
  private selectedAvatar: AvatarId = DEFAULT_AVATAR_ID;
  private menuOpen = false;
  private difficultyHandler: ((id: DifficultyId) => void) | null = null;
  private avatarHandler: ((id: AvatarId) => void) | null = null;
  private startHandler: (() => void) | null = null;
  private portalHintKey = '__initial';

  constructor() {
    this.buildDifficultyCards();
    this.buildAvatarCards();
    this.menuStartButton.addEventListener('click', () => {
      if (this.menuOpen) this.startHandler?.();
    });
  }

  update(snapshot: HudSnapshot): void {
    const hpRatio = snapshot.maxHp > 0 ? Math.max(0, Math.min(1, snapshot.hp / snapshot.maxHp)) : 0;
    this.setStyle(this.hpFill, 'width', `${(hpRatio * 100).toFixed(1)}%`);
    this.setText(this.hpText, `${Math.ceil(Math.max(0, snapshot.hp))}/${snapshot.maxHp}`);
    this.toggleClass(this.hpPanel, 'low', hpRatio < 0.35);

    const xpRatio = snapshot.xpToNext > 0 ? Math.max(0, Math.min(1, snapshot.xp / snapshot.xpToNext)) : 0;
    this.setStyle(this.xpFill, 'width', `${(xpRatio * 100).toFixed(1)}%`);
    this.setText(this.xpText, `${snapshot.xp}/${snapshot.xpToNext}`);
    this.setText(this.levelValue, String(snapshot.level));
    this.setText(this.waveValue, String(snapshot.wave));
    this.setText(this.killsValue, String(snapshot.kills));
    this.setText(this.regionValue, snapshot.regionName);
    this.setText(this.sanctuaryValue, `${snapshot.sanctuaryActive}/${snapshot.sanctuaryTotal} santuários`);
    this.setText(this.waveSub, snapshot.threatsRemaining > 0 ? `${snapshot.threatsRemaining} ameaças` : 'setor limpo');
    this.setText(this.timerValue, formatTime(snapshot.elapsed));
    this.setText(this.dimensionValue, snapshot.dimensionName);
    this.setStyleVar(this.dimensionPill, '--dim-accent', snapshot.dimensionAccent);

    this.setStyle(this.dashFill, 'width', `${(Math.max(0, Math.min(1, snapshot.dashFraction)) * 100).toFixed(1)}%`);
    this.toggleClass(this.dashMeter, 'ready', snapshot.dashReady);
    this.renderWeapons(snapshot.weapons);
  }

  // ---------------------------------------------------------------- menu

  showMenu(
    selectedDifficulty: DifficultyId,
    selectedAvatar: AvatarId,
    onSelectDifficulty: (id: DifficultyId) => void,
    onSelectAvatar: (id: AvatarId) => void,
    onStart: () => void,
  ): void {
    this.menuOpen = true;
    this.difficultyHandler = onSelectDifficulty;
    this.avatarHandler = onSelectAvatar;
    this.startHandler = onStart;
    this.selectDifficulty(selectedDifficulty);
    this.selectAvatar(selectedAvatar);
    this.menuOverlay.classList.remove('hidden');
    this.menuOverlay.scrollTop = 0;
  }

  hideMenu(): void {
    this.menuOpen = false;
    this.difficultyHandler = null;
    this.avatarHandler = null;
    this.startHandler = null;
    this.menuOverlay.classList.add('hidden');
  }

  selectDifficulty(id: DifficultyId): void {
    this.selectedDifficulty = id;
    for (const card of this.difficultyCards.querySelectorAll<HTMLElement>('.difficulty-card')) {
      const selected = card.dataset.difficulty === id;
      card.classList.toggle('selected', selected);
      card.setAttribute('aria-checked', selected ? 'true' : 'false');
    }
    this.syncMenuSummary();
  }

  selectAvatar(id: AvatarId): void {
    this.selectedAvatar = id;
    for (const card of this.avatarCards.querySelectorAll<HTMLElement>('.avatar-card')) {
      const selected = card.dataset.avatar === id;
      card.classList.toggle('selected', selected);
      card.setAttribute('aria-checked', selected ? 'true' : 'false');
    }
    this.syncMenuSummary();
  }

  private syncMenuSummary(): void {
    if (!this.menuStartHint) return;
    const difficulty = DIFFICULTIES.find((candidate) => candidate.id === this.selectedDifficulty);
    const avatar = requireAvatar(this.selectedAvatar);
    this.menuStartHint.textContent = difficulty ? `Dificuldade: ${difficulty.name} · Avatar: ${avatar.name}` : avatar.name;
  }

  private buildAvatarCards(): void {
    let previews = new Map<AvatarId, string>();
    try {
      previews = createAvatarPreviews(168);
    } catch {
      // Cards fall back to the avatar initial.
    }
    const cards = AVATARS.map((avatar) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'avatar-card';
      button.dataset.avatar = avatar.id;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', 'false');
      button.title = `${avatar.tagline} — ${avatar.perk}`;
      button.style.setProperty('--accent', avatar.accent);

      const portrait = document.createElement('span');
      portrait.className = 'avatar-portrait';
      const source = previews.get(avatar.id);
      if (source) {
        const image = document.createElement('img');
        image.src = source;
        image.alt = '';
        image.draggable = false;
        portrait.append(image);
      } else {
        portrait.textContent = avatar.name.slice(0, 1);
      }

      const text = document.createElement('span');
      text.className = 'avatar-text';
      const name = document.createElement('strong');
      name.className = 'avatar-name';
      name.textContent = avatar.name;
      const perk = document.createElement('span');
      perk.className = 'avatar-perk';
      perk.textContent = avatar.perk;
      text.append(name, perk);

      button.append(portrait, text);
      button.addEventListener('click', () => {
        if (!this.menuOpen) return;
        this.selectAvatar(avatar.id);
        this.avatarHandler?.(avatar.id);
      });
      return button;
    });
    this.avatarCards.replaceChildren(...cards);
  }

  get chosenDifficulty(): DifficultyId {
    return this.selectedDifficulty;
  }

  private buildDifficultyCards(): void {
    const cards = DIFFICULTIES.map((difficulty) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'difficulty-card';
      button.dataset.difficulty = difficulty.id;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', 'false');
      button.style.setProperty('--accent', difficulty.accent);

      const head = document.createElement('span');
      head.className = 'difficulty-head';
      const name = document.createElement('strong');
      name.className = 'difficulty-name';
      name.textContent = difficulty.name;
      const mark = document.createElement('span');
      mark.className = 'difficulty-mark';
      mark.setAttribute('aria-hidden', 'true');
      head.append(name, mark);

      const tagline = document.createElement('span');
      tagline.className = 'difficulty-tagline';
      tagline.textContent = difficulty.tagline;

      const description = document.createElement('span');
      description.className = 'difficulty-desc';
      description.textContent = difficulty.description;

      const mods = document.createElement('span');
      mods.className = 'difficulty-mods';
      for (const chip of modifierChips(difficulty)) {
        const item = document.createElement('span');
        item.className = 'difficulty-mod';
        item.textContent = chip;
        mods.append(item);
      }

      button.append(head, tagline, description, mods);
      button.addEventListener('click', () => {
        if (!this.menuOpen) return;
        this.selectDifficulty(difficulty.id);
        this.difficultyHandler?.(difficulty.id);
      });
      return button;
    });
    this.difficultyCards.replaceChildren(...cards);
  }

  // ---------------------------------------------------------------- banner

  showBanner(title: string, subtitle: string, tone: 'wave' | 'boss' | 'clear' | 'danger' | 'region' | 'sanctuary'): void {
    this.presentBanner(title, subtitle, tone);
  }

  showDimensionBanner(name: string, subtitle: string, accent: string): void {
    this.presentBanner(name, `Dimensão · ${subtitle}`, 'dimension', accent);
  }

  private presentBanner(title: string, subtitle: string, tone: string, accent?: string): void {
    const strong = document.createElement('strong');
    strong.textContent = title;
    const span = document.createElement('span');
    span.textContent = subtitle;
    this.banner.replaceChildren(strong, span);
    this.banner.dataset.tone = tone;
    if (accent) this.banner.style.setProperty('--banner-accent', accent);
    else this.banner.style.removeProperty('--banner-accent');
    this.banner.classList.remove('show');
    void (this.banner as HTMLElement).offsetWidth;
    this.banner.classList.add('show');
  }

  hideBanner(): void {
    this.banner.classList.remove('show');
    this.banner.replaceChildren();
  }

  setPortalHint(targetName: string | null, accent = '#9ff4ff'): void {
    const key = targetName ? `${targetName}|${accent}` : '';
    if (key === this.portalHintKey) return;
    this.portalHintKey = key;
    if (!targetName) {
      this.portalHint.classList.remove('show');
      this.portalHint.setAttribute('aria-hidden', 'true');
      return;
    }
    this.portalHintTitle.textContent = `Portal para ${targetName}`;
    this.portalHintSub.textContent = 'Entre no círculo para atravessar';
    this.portalHint.style.setProperty('--portal-accent', accent);
    this.portalHint.classList.add('show');
    this.portalHint.setAttribute('aria-hidden', 'false');
  }

  flashPortal(accent: string): void {
    this.portalFlash.style.setProperty('--portal-accent', accent);
    this.portalFlash.animate([{ opacity: 0.9 }, { opacity: 0 }], {
      duration: 650,
      easing: 'ease-out',
    });
  }

  // ---------------------------------------------------------------- upgrade cards

  showUpgradeChoices(level: number, choices: Upgrade[], onPick: (index: number) => void): void {
    this.setText(this.upgradeLevel, String(level));
    const cards: HTMLElement[] = [];
    choices.forEach((upgrade, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = upgrade.kind === 'weapon' ? 'upgrade-card is-weapon' : 'upgrade-card';
      button.dataset.index = String(index);
      if (upgrade.accent) button.style.setProperty('--weapon-accent', upgrade.accent);

      const key = document.createElement('span');
      key.className = 'upgrade-key';
      key.textContent = String(index + 1);

      const glyph = document.createElement('span');
      glyph.className = 'upgrade-glyph';
      glyph.textContent = upgrade.glyph;
      glyph.setAttribute('aria-hidden', 'true');

      const text = document.createElement('span');
      text.className = 'upgrade-text';

      if (upgrade.tag) {
        const tag = document.createElement('span');
        tag.className = 'upgrade-tag';
        tag.textContent = upgrade.tag;
        text.append(tag);
      }

      const name = document.createElement('strong');
      name.className = 'upgrade-name';
      name.textContent = upgrade.name;

      const desc = document.createElement('span');
      desc.className = 'upgrade-desc';
      desc.textContent = upgrade.description;

      text.append(name, desc);
      button.append(key, glyph, text);
      button.addEventListener('click', () => onPick(index));
      cards.push(button);
    });
    this.upgradeCards.replaceChildren(...cards);
    this.upgradeOverlay.classList.remove('hidden');
  }

  hideUpgradeChoices(): void {
    this.upgradeOverlay.classList.add('hidden');
  }

  // ---------------------------------------------------------------- overlays

  showGameOver(stats: GameOverStats, onRetry: () => void, onMenu: () => void): void {
    this.setText(this.gameOverEyebrow, `Sinal perdido · ${stats.regionName}`);
    const entries: Array<[string, string]> = [
      ['Onda', String(stats.wave)],
      ['Abates', String(stats.kills)],
      ['Nível', String(stats.level)],
      ['Tempo', formatTime(stats.elapsed)],
      ['Dificuldade', stats.difficultyName],
      ['Santuários', stats.sanctuaries],
    ];
    const cells = entries.map(([label, value]) => {
      const cell = document.createElement('div');
      cell.className = 'stat-cell';
      const labelEl = document.createElement('span');
      labelEl.textContent = label;
      const valueEl = document.createElement('strong');
      valueEl.textContent = value;
      cell.append(labelEl, valueEl);
      return cell;
    });
    this.gameOverStats.replaceChildren(...cells);
    this.retryButton.onclick = () => onRetry();
    this.gameOverMenuButton.onclick = () => onMenu();
    this.gameOverOverlay.classList.remove('hidden');
  }

  hideGameOver(): void {
    this.gameOverOverlay.classList.add('hidden');
  }

  showPause(onResume: () => void, onMenu: () => void): void {
    this.resumeButton.onclick = () => onResume();
    this.pauseMenuButton.onclick = () => onMenu();
    this.pauseOverlay.classList.remove('hidden');
  }

  hidePause(): void {
    this.pauseOverlay.classList.add('hidden');
  }

  flashDamage(kind: 'hurt' | 'death'): void {
    this.flash.animate(
      [
        { opacity: kind === 'death' ? 0.85 : 0.34 },
        { opacity: 0 },
      ],
      { duration: kind === 'death' ? 480 : 220, easing: 'ease-out' },
    );
    this.damageVignette.animate(
      [
        { opacity: kind === 'death' ? 1 : 0.8 },
        { opacity: 0 },
      ],
      { duration: kind === 'death' ? 900 : 420, easing: 'ease-out' },
    );
    if (kind === 'hurt') {
      this.hpPanel.animate(
        [
          { transform: 'translateX(0)' },
          { transform: 'translateX(-5px)' },
          { transform: 'translateX(4px)' },
          { transform: 'translateX(0)' },
        ],
        { duration: 220, easing: 'ease-out' },
      );
    }
  }

  pulseLevelUp(): void {
    this.levelValue.animate(
      [
        { transform: 'scale(1)', color: '#f5fbff' },
        { transform: 'scale(1.5)', color: '#ffe38a' },
        { transform: 'scale(1)', color: '#f5fbff' },
      ],
      { duration: 420, easing: 'ease-out' },
    );
    this.xpFill.animate([{ filter: 'brightness(2.4)' }, { filter: 'brightness(1)' }], {
      duration: 500,
      easing: 'ease-out',
    });
  }

  pulsePickup(): void {
    this.xpFill.animate([{ filter: 'brightness(1.9)' }, { filter: 'brightness(1)' }], {
      duration: 180,
      easing: 'ease-out',
    });
  }

  hideHint(): void {
    this.hint?.classList.add('faded');
  }

  showHint(): void {
    this.hint?.classList.remove('faded');
  }

  // ---------------------------------------------------------------- internals

  private renderWeapons(weapons: HudWeapon[]): void {
    const key = weapons.map((weapon) => `${weapon.id}:${weapon.level}`).join('|');
    if (key === this.weaponKey) return;
    this.weaponKey = key;
    const chips = weapons.map(({ id, level }) => {
      const def = WEAPON_DEFS[id];
      const chip = document.createElement('span');
      chip.className = 'weapon-chip';
      chip.dataset.weapon = id;
      chip.style.setProperty('--accent', def.accent);
      const glyph = document.createElement('span');
      glyph.className = 'weapon-glyph';
      glyph.textContent = def.glyph;
      glyph.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.className = 'weapon-name';
      name.textContent = def.short;
      const levelEl = document.createElement('span');
      levelEl.className = 'weapon-level';
      levelEl.textContent = `Nv ${level}`;
      chip.append(glyph, name, levelEl);
      return chip;
    });
    this.weaponList.replaceChildren(...chips);
  }

  private setText(element: Element, value: string): void {
    if (this.cache.get(`text:${element.id}`) === value) return;
    this.cache.set(`text:${element.id}`, value);
    element.textContent = value;
  }

  private setStyle(element: HTMLElement, property: 'width', value: string): void {
    const key = `style:${element.id}:${property}`;
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    element.style.setProperty(property, value);
  }

  private setStyleVar(element: HTMLElement, property: string, value: string): void {
    const key = `stylevar:${element.id}:${property}`;
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    element.style.setProperty(property, value);
  }

  private toggleClass(element: Element, className: string, force: boolean): void {
    const key = `class:${element.id}:${className}`;
    const previous = this.cache.get(key) === '1';
    if (previous === force) return;
    this.cache.set(key, force ? '1' : '0');
    element.classList.toggle(className, force);
  }

  private getElement(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Missing HUD element: ${selector}`);
    return element;
  }
}

function modifierChips(difficulty: DifficultyDef): string[] {
  if (
    difficulty.enemyHp === 1 &&
    difficulty.enemyDamage === 1 &&
    difficulty.enemySpeed === 1 &&
    difficulty.spawnIntervalMul === 1 &&
    difficulty.countMul === 1
  ) {
    return ['Sem modificadores'];
  }
  return [
    `Vida ${formatModifier(difficulty.enemyHp)}`,
    `Dano ${formatModifier(difficulty.enemyDamage)}`,
    `Hordas ${formatModifier(difficulty.countMul)}`,
    `Ritmo ${formatModifier(1 / difficulty.spawnIntervalMul)}`,
  ];
}

function formatTime(elapsed: number): string {
  const minutes = Math.floor(elapsed / 60)
    .toString()
    .padStart(2, '0');
  const seconds = Math.floor(elapsed % 60)
    .toString()
    .padStart(2, '0');
  return `${minutes}:${seconds}`;
}
