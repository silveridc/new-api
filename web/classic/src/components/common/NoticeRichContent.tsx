/*
Copyright (C) 2025 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

import { createElement, type CSSProperties, type ReactNode } from 'react';
import { Banner, Button, Card, Divider, Tag } from '@douyinfe/semi-ui';
import type { Config } from 'dompurify';

export const SEMI_BANNER_TYPES = [
  'info',
  'warning',
  'success',
  'danger',
] as const;
export type SemiBannerType = (typeof SEMI_BANNER_TYPES)[number];

export const SEMI_TAG_COLORS = [
  'blue',
  'green',
  'orange',
  'red',
  'purple',
  'cyan',
  'grey',
] as const;
export type SemiTagColor = (typeof SEMI_TAG_COLORS)[number];

export const SEMI_TAG_VARIANTS = ['light', 'solid', 'ghost'] as const;
export type SemiTagVariant = (typeof SEMI_TAG_VARIANTS)[number];

export const SEMI_BUTTON_TYPES = [
  'primary',
  'secondary',
  'tertiary',
  'warning',
  'danger',
] as const;
export type SemiButtonType = (typeof SEMI_BUTTON_TYPES)[number];

export const SEMI_BUTTON_THEMES = ['solid', 'light', 'outline'] as const;
export type SemiButtonTheme = (typeof SEMI_BUTTON_THEMES)[number];

export const SEMI_NOTICE_ANIMATIONS = [
  'none',
  'fade-up',
  'zoom-in',
  'pulse',
  'shine',
] as const;
export type SemiNoticeAnimation = (typeof SEMI_NOTICE_ANIMATIONS)[number];

export function normalizeBannerType(
  value: string | null | undefined,
): SemiBannerType {
  return SEMI_BANNER_TYPES.includes(value as SemiBannerType)
    ? (value as SemiBannerType)
    : 'info';
}

export function normalizeTagColor(
  value: string | null | undefined,
): SemiTagColor {
  return SEMI_TAG_COLORS.includes(value as SemiTagColor)
    ? (value as SemiTagColor)
    : 'blue';
}

export function normalizeTagVariant(
  value: string | null | undefined,
): SemiTagVariant {
  return SEMI_TAG_VARIANTS.includes(value as SemiTagVariant)
    ? (value as SemiTagVariant)
    : 'light';
}

export function normalizeButtonType(
  value: string | null | undefined,
): SemiButtonType {
  return SEMI_BUTTON_TYPES.includes(value as SemiButtonType)
    ? (value as SemiButtonType)
    : 'primary';
}

export function normalizeButtonTheme(
  value: string | null | undefined,
): SemiButtonTheme {
  return SEMI_BUTTON_THEMES.includes(value as SemiButtonTheme)
    ? (value as SemiButtonTheme)
    : 'solid';
}

export function normalizeSemiAnimation(
  value: string | null | undefined,
): SemiNoticeAnimation {
  return SEMI_NOTICE_ANIMATIONS.includes(value as SemiNoticeAnimation)
    ? (value as SemiNoticeAnimation)
    : 'none';
}

export function semiAnimClass(anim: SemiNoticeAnimation): string {
  return anim === 'none' ? '' : `notice-semi-anim-${anim}`;
}

export function sanitizeNoticeHref(href: string | null | undefined): string {
  const trimmed = (href ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return '';
}

export const noticeHtmlPolicy: Config = {
  ALLOWED_TAGS: [
    'p',
    'h2',
    'h3',
    'strong',
    'b',
    'em',
    'i',
    's',
    'del',
    'u',
    'blockquote',
    'ul',
    'ol',
    'li',
    'br',
    'hr',
    'pre',
    'code',
    'a',
    'div',
    'span',
  ],
  ALLOWED_ATTR: [
    'href',
    'start',
    'target',
    'rel',
    'data-semi-component',
    'data-semi-type',
    'data-semi-title',
    'data-semi-color',
    'data-semi-variant',
    'data-semi-theme',
    'data-semi-text',
    'data-semi-anim',
  ],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};

const SAFE_HTML_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'div',
  'span',
  'strong',
  'b',
  'em',
  'i',
  's',
  'del',
  'u',
  'blockquote',
  'ul',
  'ol',
  'li',
  'pre',
  'code',
  'a',
  'br',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

const VOID_TAGS = new Set(['br', 'hr']);

const INLINE_HTML_TAGS = new Set([
  'a',
  'b',
  'br',
  'code',
  'del',
  'em',
  'i',
  's',
  'span',
  'strong',
  'u',
]);

function renderElementChildren(element: Element, prefix: string): ReactNode[] {
  return Array.from(element.childNodes).map((child, index) =>
    renderDomNode(child, `${prefix}-${index}`),
  );
}

function renderSemiElement(
  element: Element,
  component: string,
  key: string,
  staggerMs = 0,
): ReactNode {
  const anim = normalizeSemiAnimation(element.getAttribute('data-semi-anim'));
  const animClass = semiAnimClass(anim);
  const entranceDelayStyle =
    staggerMs > 0 && (anim === 'fade-up' || anim === 'zoom-in')
      ? ({ '--notice-anim-delay': `${staggerMs}ms` } as CSSProperties)
      : undefined;

  switch (component) {
    case 'banner': {
      const title = element.getAttribute('data-semi-title') || undefined;
      return (
        <Banner
          key={key}
          fullMode={false}
          closeIcon={null}
          bordered
          type={normalizeBannerType(element.getAttribute('data-semi-type'))}
          title={title}
          description={
            <div className='notice-semi-body'>
              {renderElementChildren(element, key)}
            </div>
          }
          className={['!rounded-lg my-2', animClass].filter(Boolean).join(' ')}
          style={entranceDelayStyle}
        />
      );
    }
    case 'card': {
      const title = element.getAttribute('data-semi-title') || undefined;
      return (
        <Card
          key={key}
          shadows='hover'
          title={title}
          className={['!rounded-xl my-2', animClass].filter(Boolean).join(' ')}
          style={entranceDelayStyle}
        >
          <div className='notice-semi-body'>
            {renderElementChildren(element, key)}
          </div>
        </Card>
      );
    }
    case 'tag':
      return (
        <Tag
          key={key}
          color={normalizeTagColor(element.getAttribute('data-semi-color'))}
          type={normalizeTagVariant(element.getAttribute('data-semi-variant'))}
          className={['align-middle mx-0.5', animClass]
            .filter(Boolean)
            .join(' ')}
          style={entranceDelayStyle}
        >
          {element.textContent || ''}
        </Tag>
      );
    case 'button': {
      const safeHref = sanitizeNoticeHref(element.getAttribute('href'));
      const btnType = normalizeButtonType(
        element.getAttribute('data-semi-type'),
      );
      const btnTheme = normalizeButtonTheme(
        element.getAttribute('data-semi-theme'),
      );
      const label = element.textContent || '';
      if (safeHref) {
        const lower = safeHref.toLowerCase();
        const isHttp =
          lower.startsWith('https://') || lower.startsWith('http://');
        return (
          <a
            key={key}
            href={safeHref}
            target={isHttp ? '_blank' : undefined}
            rel={isHttp ? 'noopener noreferrer' : undefined}
            className={[
              `semi-button semi-button-${btnType} semi-button-${btnTheme} semi-button-size-small notice-semi-link-button`,
              animClass,
            ]
              .filter(Boolean)
              .join(' ')}
            style={entranceDelayStyle}
          >
            <span className='semi-button-content'>{label}</span>
          </a>
        );
      }
      return (
        <Button
          key={key}
          type={btnType}
          theme={btnTheme}
          size='small'
          disabled
          className={['align-middle mx-0.5', animClass]
            .filter(Boolean)
            .join(' ')}
          style={entranceDelayStyle}
        >
          {label}
        </Button>
      );
    }
    case 'divider': {
      const text = element.getAttribute('data-semi-text') || undefined;
      return (
        <Divider
          key={key}
          align='center'
          margin='12px'
          className={animClass || undefined}
          style={entranceDelayStyle}
        >
          {text}
        </Divider>
      );
    }
    default:
      return (
        <div key={key} className='notice-semi-body'>
          {renderElementChildren(element, key)}
        </div>
      );
  }
}

function renderDomNode(node: ChildNode, key: string, staggerMs = 0): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const element = node as Element;
  const semiComponent = element.getAttribute('data-semi-component');
  if (semiComponent) {
    return renderSemiElement(element, semiComponent, key, staggerMs);
  }

  const tag = element.tagName.toLowerCase();
  if (!SAFE_HTML_TAGS.has(tag)) {
    if (!element.querySelector('[data-semi-component]')) {
      const Wrapper = INLINE_HTML_TAGS.has(tag) ? 'span' : 'div';
      return (
        <Wrapper
          key={key}
          dangerouslySetInnerHTML={{ __html: element.outerHTML }}
        />
      );
    }
    return renderElementChildren(element, key);
  }

  if (VOID_TAGS.has(tag)) {
    return createElement(tag, { key });
  }

  const resolvedTag =
    tag === 'p' && element.querySelector('[data-semi-component="tag"]')
      ? 'div'
      : tag;
  const props: Record<string, unknown> =
    resolvedTag !== tag ? { key, className: 'notice-rich-paragraph' } : { key };
  if (tag === 'a') {
    const safeHref = sanitizeNoticeHref(element.getAttribute('href'));
    if (safeHref) {
      props.href = safeHref;
      const lower = safeHref.toLowerCase();
      if (lower.startsWith('https://') || lower.startsWith('http://')) {
        props.target = '_blank';
        props.rel = 'noopener noreferrer';
      }
    }
  } else if (tag === 'ol') {
    const startAttr = element.getAttribute('start');
    if (startAttr && /^\d+$/.test(startAttr)) {
      props.start = Number(startAttr);
    }
  }

  return createElement(
    resolvedTag,
    props,
    ...renderElementChildren(element, key),
  );
}

export interface NoticeRichContentProps {
  html: string;
  className?: string;
}

export default function NoticeRichContent({
  html,
  className,
}: NoticeRichContentProps) {
  if (
    !html.includes('data-semi-component') ||
    typeof DOMParser === 'undefined'
  ) {
    return (
      <div dangerouslySetInnerHTML={{ __html: html }} className={className} />
    );
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const children = Array.from(doc.body.childNodes).map((child, index) =>
    renderDomNode(child, `notice-${index}`, Math.min(index * 60, 300)),
  );

  return <div className={className}>{children}</div>;
}
