import docAdd from "./icons/ic_fluent_document_add_20_regular.svg?raw";
import folderOpen from "./icons/ic_fluent_folder_open_20_regular.svg?raw";
import save from "./icons/ic_fluent_save_20_regular.svg?raw";
import saveEdit from "./icons/ic_fluent_save_edit_20_regular.svg?raw";
import saveSync from "./icons/ic_fluent_save_sync_20_regular.svg?raw";
import edit from "./icons/ic_fluent_edit_20_regular.svg?raw";
import split from "./icons/ic_fluent_split_vertical_20_regular.svg?raw";
import eye from "./icons/ic_fluent_eye_20_regular.svg?raw";
import bold from "./icons/ic_fluent_text_bold_20_regular.svg?raw";
import italic from "./icons/ic_fluent_text_italic_20_regular.svg?raw";
import strike from "./icons/ic_fluent_text_strikethrough_20_regular.svg?raw";
import code from "./icons/ic_fluent_code_20_regular.svg?raw";
import link from "./icons/ic_fluent_link_20_regular.svg?raw";
import image from "./icons/ic_fluent_image_20_regular.svg?raw";
import h1 from "./icons/ic_fluent_text_header_1_20_regular.svg?raw";
import h2 from "./icons/ic_fluent_text_header_2_20_regular.svg?raw";
import h3 from "./icons/ic_fluent_text_header_3_20_regular.svg?raw";
import bullet from "./icons/ic_fluent_text_bullet_list_ltr_20_regular.svg?raw";
import ordered from "./icons/ic_fluent_text_number_list_ltr_20_regular.svg?raw";
import task from "./icons/ic_fluent_task_list_ltr_20_regular.svg?raw";
import quote from "./icons/ic_fluent_text_quote_20_regular.svg?raw";
import codeBlock from "./icons/ic_fluent_code_block_20_regular.svg?raw";
import panel from "./icons/ic_fluent_panel_left_20_regular.svg?raw";
import pdf from "./icons/ic_fluent_document_pdf_20_regular.svg?raw";
import moon from "./icons/ic_fluent_weather_moon_20_regular.svg?raw";
import sun from "./icons/ic_fluent_weather_sunny_20_regular.svg?raw";
import iTable from "./icons/ic_fluent_table_20_regular.svg?raw";
import iTableAdd from "./icons/ic_fluent_table_add_20_regular.svg?raw";
import iRowAbove from "./icons/ic_fluent_table_stack_above_20_regular.svg?raw";
import iRowBelow from "./icons/ic_fluent_table_stack_below_20_regular.svg?raw";
import iColLeft from "./icons/ic_fluent_table_stack_left_20_regular.svg?raw";
import iColRight from "./icons/ic_fluent_table_stack_right_20_regular.svg?raw";
import iRowUp from "./icons/ic_fluent_table_move_above_20_regular.svg?raw";
import iRowDown from "./icons/ic_fluent_table_move_below_20_regular.svg?raw";
import iColMoveLeft from "./icons/ic_fluent_table_move_left_20_regular.svg?raw";
import iColMoveRight from "./icons/ic_fluent_table_move_right_20_regular.svg?raw";
import iAlignLeft from "./icons/ic_fluent_text_align_left_20_regular.svg?raw";
import iAlignCenter from "./icons/ic_fluent_text_align_center_20_regular.svg?raw";
import iAlignRight from "./icons/ic_fluent_text_align_right_20_regular.svg?raw";
import iRowDelete from "./icons/ic_fluent_table_delete_row_20_regular.svg?raw";
import iColDelete from "./icons/ic_fluent_table_delete_column_20_regular.svg?raw";
import info from "./icons/ic_fluent_info_20_regular.svg?raw";
import darkTheme from "./icons/ic_fluent_dark_theme_20_regular.svg?raw";
import matchCase from "./icons/ic_fluent_text_change_case_20_regular.svg?raw";
import wholeWord from "./icons/ic_fluent_text_whole_word_20_regular.svg?raw";
import regexp from "./icons/ic_fluent_text_period_asterisk_20_regular.svg?raw";
import arrowUp from "./icons/ic_fluent_arrow_up_20_regular.svg?raw";
import arrowDown from "./icons/ic_fluent_arrow_down_20_regular.svg?raw";
import dismiss from "./icons/ic_fluent_dismiss_20_regular.svg?raw";
import chevronRight from "./icons/ic_fluent_chevron_right_20_regular.svg?raw";
import chevronDown from "./icons/ic_fluent_chevron_down_20_regular.svg?raw";
import swap from "./icons/ic_fluent_arrow_swap_20_regular.svg?raw";
import repeatAll from "./icons/ic_fluent_arrow_repeat_all_20_regular.svg?raw";

const TONES = {
  blue: "#0078d4",
  green: "#2e8b57",
  orange: "#ca5010",
  red: "#d13438",
  purple: "#8764b8",
  teal: "#038387",
  gold: "#c19c00",
} as const;

const ICONS = {
  new: [docAdd, "green"],
  open: [folderOpen, "gold"],
  save: [save, "blue"],
  saveAs: [saveEdit, "blue"],
  autosave: [saveSync, "green"],
  editor: [edit, "teal"],
  split: [split, "teal"],
  preview: [eye, "teal"],
  bold: [bold, "blue"],
  italic: [italic, "teal"],
  strike: [strike, "red"],
  code: [code, "purple"],
  link: [link, "blue"],
  image: [image, "green"],
  h1: [h1, "orange"],
  h2: [h2, "orange"],
  h3: [h3, "orange"],
  bullet: [bullet, "teal"],
  ordered: [ordered, "teal"],
  task: [task, "green"],
  quote: [quote, "gold"],
  codeBlock: [codeBlock, "purple"],
  toc: [panel, "blue"],
  pdf: [pdf, "red"],
  auto: [darkTheme, "teal"],
  about: [info, "blue"],
  table: [iTable, "blue"],
  tableAdd: [iTableAdd, "green"],
  rowAbove: [iRowAbove, "teal"],
  rowBelow: [iRowBelow, "teal"],
  colLeft: [iColLeft, "teal"],
  colRight: [iColRight, "teal"],
  rowUp: [iRowUp, "purple"],
  rowDown: [iRowDown, "purple"],
  colMoveLeft: [iColMoveLeft, "purple"],
  colMoveRight: [iColMoveRight, "purple"],
  alignLeft: [iAlignLeft, "blue"],
  alignCenter: [iAlignCenter, "blue"],
  alignRight: [iAlignRight, "blue"],
  rowDelete: [iRowDelete, "red"],
  colDelete: [iColDelete, "red"],
  dark: [moon, "purple"],
  light: [sun, "orange"],
  matchCase: [matchCase, "blue"],
  wholeWord: [wholeWord, "teal"],
  regexp: [regexp, "purple"],
  findPrev: [arrowUp, "blue"],
  findNext: [arrowDown, "blue"],
  close: [dismiss, "red"],
  expand: [chevronRight, "teal"],
  collapse: [chevronDown, "teal"],
  replace: [swap, "orange"],
  replaceAll: [repeatAll, "orange"],
} as const satisfies Record<string, readonly [string, keyof typeof TONES]>;

export type IconName = keyof typeof ICONS;

export const sprite = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0">${Object.entries(ICONS)
    .map(([name, [svg, tone]]) =>
      svg
        .replace(/<svg[^>]*(viewBox="[^"]*")[^>]*>/, `<symbol id="i-${name}" $1>`)
        .replace("</svg>", "</symbol>")
        .replaceAll("#212121", TONES[tone]),
    )
    .join("")}</svg>`;

export const icon = (name: IconName) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
