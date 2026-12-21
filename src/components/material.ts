import React from 'react';
import { createComponent } from '@lit/react';

// --- Кнопки (Buttons) ---
import { MdElevatedButton } from '@material/web/button/elevated-button.js';
import { MdFilledButton } from '@material/web/button/filled-button.js';
import { MdFilledTonalButton } from '@material/web/button/filled-tonal-button.js';
import { MdOutlinedButton } from '@material/web/button/outlined-button.js';
import { MdTextButton } from '@material/web/button/text-button.js';

// --- Кнопки с иконками и FAB ---
import { MdIconButton } from '@material/web/iconbutton/icon-button.js';
import { MdFilledIconButton } from '@material/web/iconbutton/filled-icon-button.js';
import { MdFilledTonalIconButton } from '@material/web/iconbutton/filled-tonal-icon-button.js';
import { MdOutlinedIconButton } from '@material/web/iconbutton/outlined-icon-button.js';
import { MdFab } from '@material/web/fab/fab.js';
import { MdBrandedFab } from '@material/web/fab/branded-fab.js';

// --- Поля ввода (Text Fields) ---
import { MdFilledTextField } from '@material/web/textfield/filled-text-field.js';
import { MdOutlinedTextField } from '@material/web/textfield/outlined-text-field.js';

// --- Выбор и переключатели (Selection) ---
import { MdCheckbox } from '@material/web/checkbox/checkbox.js';
import { MdRadio } from '@material/web/radio/radio.js';
import { MdSwitch } from '@material/web/switch/switch.js';
import { MdSlider } from '@material/web/slider/slider.js';

// --- Выпадающие списки (Select) ---
import { MdFilledSelect } from '@material/web/select/filled-select.js';
import { MdOutlinedSelect } from '@material/web/select/outlined-select.js';
import { MdSelectOption } from '@material/web/select/select-option.js';

// --- Чипсы (Chips) ---
import { MdChipSet } from '@material/web/chips/chip-set.js';
import { MdAssistChip } from '@material/web/chips/assist-chip.js';
import { MdFilterChip } from '@material/web/chips/filter-chip.js';
import { MdInputChip } from '@material/web/chips/input-chip.js';
import { MdSuggestionChip } from '@material/web/chips/suggestion-chip.js';

// --- Списки и меню (Lists & Menus) ---
import { MdList } from '@material/web/list/list.js';
import { MdListItem } from '@material/web/list/list-item.js';
import { MdMenu } from '@material/web/menu/menu.js';
import { MdMenuItem } from '@material/web/menu/menu-item.js';
import { MdSubMenu } from '@material/web/menu/sub-menu.js';

// --- Навигация и прогресс (Tabs, Progress, Dialogs) ---
import { MdTabs } from '@material/web/tabs/tabs.js';
import { MdPrimaryTab } from '@material/web/tabs/primary-tab.js';
import { MdSecondaryTab } from '@material/web/tabs/secondary-tab.js';
import { MdDialog } from '@material/web/dialog/dialog.js';
import { MdLinearProgress } from '@material/web/progress/linear-progress.js';
import { MdCircularProgress } from '@material/web/progress/circular-progress.js';

// --- Утилиты (Icons, Dividers, Badges, Elevation, Ripple) ---
import { MdIcon } from '@material/web/icon/icon.js';
import { MdDivider } from '@material/web/divider/divider.js';
import { MdElevation } from '@material/web/elevation/elevation.js';
import { MdRipple } from '@material/web/ripple/ripple.js';

// ================= ОБЁРТКИ ДЛЯ REACT =================

// Кнопки
export const ElevatedButton = createComponent({ tagName: 'md-elevated-button', elementClass: MdElevatedButton, react: React });
export const FilledButton = createComponent({ tagName: 'md-filled-button', elementClass: MdFilledButton, react: React });
export const FilledTonalButton = createComponent({ tagName: 'md-filled-tonal-button', elementClass: MdFilledTonalButton, react: React });
export const OutlinedButton = createComponent({ tagName: 'md-outlined-button', elementClass: MdOutlinedButton, react: React });
export const TextButton = createComponent({ tagName: 'md-text-button', elementClass: MdTextButton, react: React });

// Иконки-кнопки и FAB
export const IconButton = createComponent({ tagName: 'md-icon-button', elementClass: MdIconButton, react: React, events: { onInput: 'input', onChange: 'change' } });
export const FilledIconButton = createComponent({ tagName: 'md-filled-icon-button', elementClass: MdFilledIconButton, react: React, events: { onInput: 'input', onChange: 'change' } });
export const FilledTonalIconButton = createComponent({ tagName: 'md-filled-tonal-icon-button', elementClass: MdFilledTonalIconButton, react: React, events: { onInput: 'input', onChange: 'change' } });
export const OutlinedIconButton = createComponent({ tagName: 'md-outlined-icon-button', elementClass: MdOutlinedIconButton, react: React, events: { onInput: 'input', onChange: 'change' } });
export const Fab = createComponent({ tagName: 'md-fab', elementClass: MdFab, react: React });
export const BrandedFab = createComponent({ tagName: 'md-branded-fab', elementClass: MdBrandedFab, react: React });

// Поля ввода
export const FilledTextField = createComponent({ tagName: 'md-filled-text-field', elementClass: MdFilledTextField, react: React, events: { onInput: 'input', onChange: 'change' } });
export const OutlinedTextField = createComponent({ tagName: 'md-outlined-text-field', elementClass: MdOutlinedTextField, react: React, events: { onInput: 'input', onChange: 'change' } });

// Выбор и переключатели
export const Checkbox = createComponent({ tagName: 'md-checkbox', elementClass: MdCheckbox, react: React, events: { onInput: 'input', onChange: 'change' } });
export const Radio = createComponent({ tagName: 'md-radio', elementClass: MdRadio, react: React, events: { onInput: 'input', onChange: 'change' } });
export const Switch = createComponent({ tagName: 'md-switch', elementClass: MdSwitch, react: React, events: { onInput: 'input', onChange: 'change' } });
export const Slider = createComponent({ tagName: 'md-slider', elementClass: MdSlider, react: React, events: { onInput: 'input', onChange: 'change' } });

// Выпадающие списки
export const FilledSelect = createComponent({ tagName: 'md-filled-select', elementClass: MdFilledSelect, react: React, events: { onInput: 'input', onChange: 'change', onOpening: 'opening', onOpened: 'opened', onClosing: 'closing', onClosed: 'closed' } });
export const OutlinedSelect = createComponent({ tagName: 'md-outlined-select', elementClass: MdOutlinedSelect, react: React, events: { onInput: 'input', onChange: 'change', onOpening: 'opening', onOpened: 'opened', onClosing: 'closing', onClosed: 'closed' } });
export const SelectOption = createComponent({ tagName: 'md-select-option', elementClass: MdSelectOption, react: React, events: { onCloseMenu: 'close-menu' } });

// Чипсы
export const ChipSet = createComponent({ tagName: 'md-chip-set', elementClass: MdChipSet, react: React });
export const AssistChip = createComponent({ tagName: 'md-assist-chip', elementClass: MdAssistChip, react: React });
export const FilterChip = createComponent({ tagName: 'md-filter-chip', elementClass: MdFilterChip, react: React, events: { onRemove: 'remove' } });
export const InputChip = createComponent({ tagName: 'md-input-chip', elementClass: MdInputChip, react: React, events: { onRemove: 'remove' } });
export const SuggestionChip = createComponent({ tagName: 'md-suggestion-chip', elementClass: MdSuggestionChip, react: React });

// Списки и меню
export const List = createComponent({ tagName: 'md-list', elementClass: MdList, react: React });
export const ListItem = createComponent({ tagName: 'md-list-item', elementClass: MdListItem, react: React, events: { onRequestActivation: 'request-activation' } });
export const Menu = createComponent({ tagName: 'md-menu', elementClass: MdMenu, react: React, events: { onOpening: 'opening', onOpened: 'opened', onClosing: 'closing', onClosed: 'closed' } });
export const MenuItem = createComponent({ tagName: 'md-menu-item', elementClass: MdMenuItem, react: React, events: { onCloseMenu: 'close-menu' } });
export const SubMenu = createComponent({ tagName: 'md-sub-menu', elementClass: MdSubMenu, react: React });

// Навигация, прогресс, диалоги
export const Tabs = createComponent({ tagName: 'md-tabs', elementClass: MdTabs, react: React, events: { onChange: 'change' } });
export const PrimaryTab = createComponent({ tagName: 'md-primary-tab', elementClass: MdPrimaryTab, react: React });
export const SecondaryTab = createComponent({ tagName: 'md-secondary-tab', elementClass: MdSecondaryTab, react: React });
export const Dialog = createComponent({ tagName: 'md-dialog', elementClass: MdDialog, react: React, events: { onOpen: 'open', onOpened: 'opened', onClose: 'close', onClosed: 'closed', onCancel: 'cancel' } });
export const LinearProgress = createComponent({ tagName: 'md-linear-progress', elementClass: MdLinearProgress, react: React });
export const CircularProgress = createComponent({ tagName: 'md-circular-progress', elementClass: MdCircularProgress, react: React });

// Утилиты
export const Icon = createComponent({ tagName: 'md-icon', elementClass: MdIcon, react: React });
export const Divider = createComponent({ tagName: 'md-divider', elementClass: MdDivider, react: React });
export const Elevation = createComponent({ tagName: 'md-elevation', elementClass: MdElevation, react: React });
export const Ripple = createComponent({ tagName: 'md-ripple', elementClass: MdRipple, react: React });
