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

import type { KeyboardEvent, MouseEvent } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from '@tiptap/react';
import {
  Banner,
  Button,
  Card,
  Divider,
  Input,
  Popover,
  Select,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import { useTranslation } from 'react-i18next';
import {
  SEMI_BANNER_TYPES,
  SEMI_BUTTON_THEMES,
  SEMI_BUTTON_TYPES,
  SEMI_NOTICE_ANIMATIONS,
  SEMI_TAG_COLORS,
  SEMI_TAG_VARIANTS,
  normalizeBannerType,
  normalizeButtonTheme,
  normalizeButtonType,
  normalizeSemiAnimation,
  normalizeTagColor,
  normalizeTagVariant,
  sanitizeNoticeHref,
  semiAnimClass,
  type SemiNoticeAnimation,
} from '../common/NoticeRichContent';

const ANIMATION_LABEL_KEYS: Record<SemiNoticeAnimation, string> = {
  none: 'noticeEditor.semi.animNone',
  'fade-up': 'noticeEditor.semi.animFadeUp',
  'zoom-in': 'noticeEditor.semi.animZoomIn',
  pulse: 'noticeEditor.semi.animPulse',
  shine: 'noticeEditor.semi.animShine',
};

function stopEditorEvent(event: MouseEvent | KeyboardEvent) {
  event.stopPropagation();
}

function SemiBannerView({
  node,
  updateAttributes,
  deleteNode,
}: ReactNodeViewProps) {
  const { t } = useTranslation();
  const bannerType = normalizeBannerType(
    typeof node.attrs.type === 'string' ? node.attrs.type : undefined,
  );
  const title = typeof node.attrs.title === 'string' ? node.attrs.title : '';
  const anim = normalizeSemiAnimation(
    typeof node.attrs.anim === 'string' ? node.attrs.anim : undefined,
  );

  return (
    <NodeViewWrapper
      as='div'
      className='notice-semi-node notice-semi-banner-node'
    >
      <div
        className='notice-semi-node-bar'
        contentEditable={false}
        onMouseDown={stopEditorEvent}
        onKeyDown={stopEditorEvent}
      >
        <span className='notice-semi-node-badge'>
          {t('noticeEditor.semi.banner')}
        </span>
        <Select
          size='small'
          value={bannerType}
          aria-label={t('noticeEditor.semi.typeLabel')}
          style={{ width: 100 }}
          optionList={SEMI_BANNER_TYPES.map((value) => ({
            value,
            label: t(`noticeEditor.semi.${value}`),
          }))}
          onChange={(value) => {
            updateAttributes({
              type: normalizeBannerType(
                typeof value === 'string' ? value : String(value ?? ''),
              ),
            });
          }}
        />
        <Select
          size='small'
          value={anim}
          aria-label={t('noticeEditor.semi.animLabel')}
          style={{ width: 112 }}
          optionList={SEMI_NOTICE_ANIMATIONS.map((value) => ({
            value,
            label: t(ANIMATION_LABEL_KEYS[value]),
          }))}
          onChange={(value) => {
            updateAttributes({
              anim: normalizeSemiAnimation(
                typeof value === 'string' ? value : String(value ?? ''),
              ),
            });
          }}
        />
        <Input
          size='small'
          value={title}
          placeholder={t('noticeEditor.semi.titlePlaceholder')}
          aria-label={t('noticeEditor.semi.titlePlaceholder')}
          style={{ flex: 1, minWidth: 140 }}
          onChange={(value) => updateAttributes({ title: value })}
        />
        <Button
          size='small'
          type='danger'
          theme='borderless'
          onClick={deleteNode}
        >
          {t('noticeEditor.semi.delete')}
        </Button>
      </div>
      <Banner
        fullMode={false}
        closeIcon={null}
        bordered
        type={bannerType}
        title={title || undefined}
        description={<NodeViewContent className='notice-semi-editable' />}
        className={['!rounded-lg', semiAnimClass(anim)]
          .filter(Boolean)
          .join(' ')}
      />
    </NodeViewWrapper>
  );
}

function SemiCardView({
  node,
  updateAttributes,
  deleteNode,
}: ReactNodeViewProps) {
  const { t } = useTranslation();
  const title = typeof node.attrs.title === 'string' ? node.attrs.title : '';
  const anim = normalizeSemiAnimation(
    typeof node.attrs.anim === 'string' ? node.attrs.anim : undefined,
  );

  return (
    <NodeViewWrapper
      as='div'
      className='notice-semi-node notice-semi-card-node'
    >
      <Card
        shadows='hover'
        className={['!rounded-xl', semiAnimClass(anim)]
          .filter(Boolean)
          .join(' ')}
        title={
          <div
            className='flex flex-wrap items-center gap-2'
            contentEditable={false}
            onMouseDown={stopEditorEvent}
            onKeyDown={stopEditorEvent}
          >
            <span className='notice-semi-node-badge'>
              {t('noticeEditor.semi.card')}
            </span>
            <Input
              size='small'
              value={title}
              placeholder={t('noticeEditor.semi.cardTitlePlaceholder')}
              aria-label={t('noticeEditor.semi.cardTitlePlaceholder')}
              style={{ width: 200, maxWidth: '100%' }}
              onChange={(value) => updateAttributes({ title: value })}
            />
            <Select
              size='small'
              value={anim}
              aria-label={t('noticeEditor.semi.animLabel')}
              style={{ width: 112 }}
              optionList={SEMI_NOTICE_ANIMATIONS.map((value) => ({
                value,
                label: t(ANIMATION_LABEL_KEYS[value]),
              }))}
              onChange={(value) => {
                updateAttributes({
                  anim: normalizeSemiAnimation(
                    typeof value === 'string' ? value : String(value ?? ''),
                  ),
                });
              }}
            />
          </div>
        }
        headerExtraContent={
          <div
            contentEditable={false}
            onMouseDown={stopEditorEvent}
            onKeyDown={stopEditorEvent}
          >
            <Button
              size='small'
              type='danger'
              theme='borderless'
              onClick={deleteNode}
            >
              {t('noticeEditor.semi.delete')}
            </Button>
          </div>
        }
      >
        <NodeViewContent className='notice-semi-editable' />
      </Card>
    </NodeViewWrapper>
  );
}

function SemiTagView({
  node,
  updateAttributes,
  deleteNode,
}: ReactNodeViewProps) {
  const { t } = useTranslation();
  const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';
  const color = normalizeTagColor(
    typeof node.attrs.color === 'string' ? node.attrs.color : undefined,
  );
  const variant = normalizeTagVariant(
    typeof node.attrs.variant === 'string' ? node.attrs.variant : undefined,
  );
  const anim = normalizeSemiAnimation(
    typeof node.attrs.anim === 'string' ? node.attrs.anim : undefined,
  );

  const popoverContent = (
    <div
      className='notice-semi-popover'
      contentEditable={false}
      onMouseDown={stopEditorEvent}
      onKeyDown={stopEditorEvent}
    >
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.textLabel')}
        </span>
        <Input
          size='small'
          value={text}
          aria-label={t('noticeEditor.semi.textLabel')}
          onChange={(value) => updateAttributes({ text: value })}
        />
      </div>
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.colorLabel')}
        </span>
        <Select
          size='small'
          value={color}
          aria-label={t('noticeEditor.semi.colorLabel')}
          style={{ width: '100%' }}
          optionList={SEMI_TAG_COLORS.map((item) => ({
            value: item,
            label: item,
          }))}
          onChange={(value) => {
            updateAttributes({
              color: normalizeTagColor(
                typeof value === 'string' ? value : String(value ?? ''),
              ),
            });
          }}
        />
      </div>
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.styleLabel')}
        </span>
        <Select
          size='small'
          value={variant}
          aria-label={t('noticeEditor.semi.styleLabel')}
          style={{ width: '100%' }}
          optionList={SEMI_TAG_VARIANTS.map((item) => ({
            value: item,
            label: t(`noticeEditor.semi.${item}`),
          }))}
          onChange={(value) => {
            updateAttributes({
              variant: normalizeTagVariant(
                typeof value === 'string' ? value : String(value ?? ''),
              ),
            });
          }}
        />
      </div>
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.animLabel')}
        </span>
        <Select
          size='small'
          value={anim}
          aria-label={t('noticeEditor.semi.animLabel')}
          style={{ width: '100%' }}
          optionList={SEMI_NOTICE_ANIMATIONS.map((item) => ({
            value: item,
            label: t(ANIMATION_LABEL_KEYS[item]),
          }))}
          onChange={(value) => {
            updateAttributes({
              anim: normalizeSemiAnimation(
                typeof value === 'string' ? value : String(value ?? ''),
              ),
            });
          }}
        />
      </div>
      <div className='flex justify-end pt-1'>
        <Button
          size='small'
          type='danger'
          theme='borderless'
          onClick={deleteNode}
        >
          {t('noticeEditor.semi.delete')}
        </Button>
      </div>
    </div>
  );

  return (
    <NodeViewWrapper as='span' className='notice-semi-inline-node'>
      <Popover trigger='click' position='bottom' content={popoverContent}>
        <Tag
          color={color}
          type={variant}
          className={['cursor-pointer align-middle mx-0.5', semiAnimClass(anim)]
            .filter(Boolean)
            .join(' ')}
        >
          {text || t('noticeEditor.semi.tagDefault')}
        </Tag>
      </Popover>
    </NodeViewWrapper>
  );
}

function SemiButtonView({
  node,
  updateAttributes,
  deleteNode,
}: ReactNodeViewProps) {
  const { t } = useTranslation();
  const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';
  const href = typeof node.attrs.href === 'string' ? node.attrs.href : '';
  const buttonType = normalizeButtonType(
    typeof node.attrs.buttonType === 'string'
      ? node.attrs.buttonType
      : undefined,
  );
  const theme = normalizeButtonTheme(
    typeof node.attrs.theme === 'string' ? node.attrs.theme : undefined,
  );
  const anim = normalizeSemiAnimation(
    typeof node.attrs.anim === 'string' ? node.attrs.anim : undefined,
  );
  const hrefInvalid = href.trim() !== '' && sanitizeNoticeHref(href) === '';

  const popoverContent = (
    <div
      className='notice-semi-popover'
      contentEditable={false}
      onMouseDown={stopEditorEvent}
      onKeyDown={stopEditorEvent}
    >
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.textLabel')}
        </span>
        <Input
          size='small'
          value={text}
          aria-label={t('noticeEditor.semi.textLabel')}
          onChange={(value) => updateAttributes({ text: value })}
        />
      </div>
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.urlLabel')}
        </span>
        <Input
          size='small'
          value={href}
          placeholder={t('noticeEditor.semi.urlPlaceholder')}
          aria-label={t('noticeEditor.semi.urlLabel')}
          onChange={(value) => updateAttributes({ href: value })}
        />
        {hrefInvalid ? (
          <Typography.Text type='danger' size='small'>
            {t('noticeEditor.semi.urlInvalid')}
          </Typography.Text>
        ) : null}
      </div>
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.typeLabel')}
        </span>
        <Select
          size='small'
          value={buttonType}
          aria-label={t('noticeEditor.semi.typeLabel')}
          style={{ width: '100%' }}
          optionList={SEMI_BUTTON_TYPES.map((item) => ({
            value: item,
            label: t(`noticeEditor.semi.${item}`),
          }))}
          onChange={(value) => {
            updateAttributes({
              buttonType: normalizeButtonType(
                typeof value === 'string' ? value : String(value ?? ''),
              ),
            });
          }}
        />
      </div>
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.styleLabel')}
        </span>
        <Select
          size='small'
          value={theme}
          aria-label={t('noticeEditor.semi.styleLabel')}
          style={{ width: '100%' }}
          optionList={SEMI_BUTTON_THEMES.map((item) => ({
            value: item,
            label: t(`noticeEditor.semi.${item}`),
          }))}
          onChange={(value) => {
            updateAttributes({
              theme: normalizeButtonTheme(
                typeof value === 'string' ? value : String(value ?? ''),
              ),
            });
          }}
        />
      </div>
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.animLabel')}
        </span>
        <Select
          size='small'
          value={anim}
          aria-label={t('noticeEditor.semi.animLabel')}
          style={{ width: '100%' }}
          optionList={SEMI_NOTICE_ANIMATIONS.map((item) => ({
            value: item,
            label: t(ANIMATION_LABEL_KEYS[item]),
          }))}
          onChange={(value) => {
            updateAttributes({
              anim: normalizeSemiAnimation(
                typeof value === 'string' ? value : String(value ?? ''),
              ),
            });
          }}
        />
      </div>
      <div className='flex justify-end pt-1'>
        <Button
          size='small'
          type='danger'
          theme='borderless'
          onClick={deleteNode}
        >
          {t('noticeEditor.semi.delete')}
        </Button>
      </div>
    </div>
  );

  return (
    <NodeViewWrapper as='span' className='notice-semi-inline-node'>
      <Popover trigger='click' position='bottom' content={popoverContent}>
        <Button
          type={buttonType}
          theme={theme}
          size='small'
          className={['align-middle mx-0.5', semiAnimClass(anim)]
            .filter(Boolean)
            .join(' ')}
          onClick={(event) => event.preventDefault()}
        >
          {text || t('noticeEditor.semi.buttonDefault')}
        </Button>
      </Popover>
    </NodeViewWrapper>
  );
}

function SemiDividerView({
  node,
  updateAttributes,
  deleteNode,
}: ReactNodeViewProps) {
  const { t } = useTranslation();
  const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';

  const popoverContent = (
    <div
      className='notice-semi-popover'
      contentEditable={false}
      onMouseDown={stopEditorEvent}
      onKeyDown={stopEditorEvent}
    >
      <div className='notice-semi-popover-field'>
        <span className='notice-semi-popover-label'>
          {t('noticeEditor.semi.textLabel')}
        </span>
        <Input
          size='small'
          value={text}
          placeholder={t('noticeEditor.semi.dividerPlaceholder')}
          aria-label={t('noticeEditor.semi.dividerPlaceholder')}
          onChange={(value) => updateAttributes({ text: value })}
        />
      </div>
      <div className='flex justify-end pt-1'>
        <Button
          size='small'
          type='danger'
          theme='borderless'
          onClick={deleteNode}
        >
          {t('noticeEditor.semi.delete')}
        </Button>
      </div>
    </div>
  );

  return (
    <NodeViewWrapper
      as='div'
      className='notice-semi-node notice-semi-divider-node'
    >
      <Popover trigger='click' position='bottom' content={popoverContent}>
        <div
          className='notice-semi-divider-hit'
          contentEditable={false}
          role='button'
          tabIndex={0}
        >
          <Divider align='center' margin='12px'>
            {text || undefined}
          </Divider>
        </div>
      </Popover>
    </NodeViewWrapper>
  );
}

export const SemiBanner = Node.create({
  name: 'semiBanner',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      type: {
        default: 'info',
        parseHTML: (element) =>
          normalizeBannerType(element.getAttribute('data-semi-type')),
      },
      title: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-semi-title') || '',
      },
      anim: {
        default: 'none',
        parseHTML: (element) =>
          normalizeSemiAnimation(element.getAttribute('data-semi-anim')),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-semi-component="banner"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const type = normalizeBannerType(
      typeof HTMLAttributes.type === 'string' ? HTMLAttributes.type : undefined,
    );
    const title =
      typeof HTMLAttributes.title === 'string' ? HTMLAttributes.title : '';
    const anim = normalizeSemiAnimation(
      typeof HTMLAttributes.anim === 'string' ? HTMLAttributes.anim : undefined,
    );
    return [
      'div',
      mergeAttributes({
        'data-semi-component': 'banner',
        'data-semi-type': type,
        ...(title ? { 'data-semi-title': title } : {}),
        ...(anim !== 'none' ? { 'data-semi-anim': anim } : {}),
      }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SemiBannerView);
  },
});

export const SemiCard = Node.create({
  name: 'semiCard',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      title: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-semi-title') || '',
      },
      anim: {
        default: 'none',
        parseHTML: (element) =>
          normalizeSemiAnimation(element.getAttribute('data-semi-anim')),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-semi-component="card"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const title =
      typeof HTMLAttributes.title === 'string' ? HTMLAttributes.title : '';
    const anim = normalizeSemiAnimation(
      typeof HTMLAttributes.anim === 'string' ? HTMLAttributes.anim : undefined,
    );
    return [
      'div',
      mergeAttributes({
        'data-semi-component': 'card',
        ...(title ? { 'data-semi-title': title } : {}),
        ...(anim !== 'none' ? { 'data-semi-anim': anim } : {}),
      }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SemiCardView);
  },
});

export const SemiTag = Node.create({
  name: 'semiTag',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      text: {
        default: '',
        parseHTML: (element) => element.textContent?.trim() || '',
      },
      color: {
        default: 'blue',
        parseHTML: (element) =>
          normalizeTagColor(element.getAttribute('data-semi-color')),
      },
      variant: {
        default: 'light',
        parseHTML: (element) =>
          normalizeTagVariant(element.getAttribute('data-semi-variant')),
      },
      anim: {
        default: 'none',
        parseHTML: (element) =>
          normalizeSemiAnimation(element.getAttribute('data-semi-anim')),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-semi-component="tag"]' }];
  },

  renderHTML({ node }) {
    const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';
    const color = normalizeTagColor(
      typeof node.attrs.color === 'string' ? node.attrs.color : undefined,
    );
    const variant = normalizeTagVariant(
      typeof node.attrs.variant === 'string' ? node.attrs.variant : undefined,
    );
    const anim = normalizeSemiAnimation(
      typeof node.attrs.anim === 'string' ? node.attrs.anim : undefined,
    );
    return [
      'span',
      {
        'data-semi-component': 'tag',
        'data-semi-color': color,
        'data-semi-variant': variant,
        ...(anim !== 'none' ? { 'data-semi-anim': anim } : {}),
      },
      text,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SemiTagView);
  },
});

export const SemiButton = Node.create({
  name: 'semiButton',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      text: {
        default: '',
        parseHTML: (element) => element.textContent?.trim() || '',
      },
      href: {
        default: '',
        parseHTML: (element) => element.getAttribute('href') || '',
      },
      buttonType: {
        default: 'primary',
        parseHTML: (element) =>
          normalizeButtonType(element.getAttribute('data-semi-type')),
      },
      theme: {
        default: 'solid',
        parseHTML: (element) =>
          normalizeButtonTheme(element.getAttribute('data-semi-theme')),
      },
      anim: {
        default: 'none',
        parseHTML: (element) =>
          normalizeSemiAnimation(element.getAttribute('data-semi-anim')),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'a[data-semi-component="button"]' }];
  },

  renderHTML({ node }) {
    const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';
    const safeHref = sanitizeNoticeHref(
      typeof node.attrs.href === 'string' ? node.attrs.href : '',
    );
    const buttonType = normalizeButtonType(
      typeof node.attrs.buttonType === 'string'
        ? node.attrs.buttonType
        : undefined,
    );
    const theme = normalizeButtonTheme(
      typeof node.attrs.theme === 'string' ? node.attrs.theme : undefined,
    );
    const anim = normalizeSemiAnimation(
      typeof node.attrs.anim === 'string' ? node.attrs.anim : undefined,
    );
    const lower = safeHref.toLowerCase();
    const isHttp = lower.startsWith('https://') || lower.startsWith('http://');
    return [
      'a',
      {
        'data-semi-component': 'button',
        'data-semi-type': buttonType,
        'data-semi-theme': theme,
        ...(anim !== 'none' ? { 'data-semi-anim': anim } : {}),
        ...(safeHref ? { href: safeHref } : {}),
        ...(isHttp ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
      },
      text,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SemiButtonView);
  },
});

export const SemiDivider = Node.create({
  name: 'semiDivider',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      text: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-semi-text') || '',
      },
    };
  },

  parseHTML() {
    return [{ tag: 'hr[data-semi-component="divider"]' }];
  },

  renderHTML({ node }) {
    const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';
    return [
      'hr',
      {
        'data-semi-component': 'divider',
        ...(text ? { 'data-semi-text': text } : {}),
      },
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SemiDividerView);
  },
});

export const semiNoticeExtensions = [
  SemiBanner,
  SemiCard,
  SemiTag,
  SemiButton,
  SemiDivider,
];
