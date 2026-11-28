import {createRootRoute, Link, Outlet} from '@tanstack/react-router'
import {
    Anchor,
    AppShell,
    Badge,
    Button,
    Card,
    Checkbox,
    Chip,
    Code,
    createTheme,
    type CSSVariablesResolver,
    Group,
    Kbd,
    type MantineColorsTuple,
    MantineProvider,
    Paper,
    rem,
    SegmentedControl,
    Select,
    Table,
    Tabs,
    Text,
    Textarea,
    TextInput,
    ThemeIcon,
    Title,
} from '@mantine/core';
import {QueryClient, QueryClientProvider, useQuery} from '@tanstack/react-query'

import '../styles.css'
import '@mantine/core/styles.css';
// ‼️ import code-highlight styles after core package styles
import '@mantine/code-highlight/styles.css';
import {RegistryProvider, useRegistryContext} from "#/context/RegistryContext.tsx";
import {IconBrandDocker} from "@tabler/icons-react";
import {fetchLastUpdatedOptions, fetchRegistriesOptions} from "#/logic/queries.ts";
import {formatDate} from "#/logic/utils.ts";
import type {Registry} from "#/logic/types.ts";
import '@fontsource/ibm-plex-sans/400.css'; // + 500, 600
import '@fontsource/ibm-plex-mono/400.css';
import {WaffleMenu} from "#/components /WaffleMenu.tsx";
import {CodeHighlightAdapterProvider, createShikiAdapter} from "@mantine/code-highlight"; // + 500

const queryClient = new QueryClient()

export const Route = createRootRoute({
    component: RootComponent,
})

type T = MantineColorsTuple;
export type PackageManager = 'npm' | 'docker' | 'golang' | 'python';

// Brand-tinted accents. Each base (index 6) is darkened from the official logo colour
// so white text on it passes WCAG AA (>= 4.5:1). Index 0-5 are tints, 7-9 are shades.
export const palettes: Record<PackageManager, T> = {
    npm: ['#f9eeed', '#f4dddb', '#ebc3c0', '#e1a5a1', '#d6827d', '#c85750', '#b8281f', '#9e221b', '#841d16', '#6b1712'] as T,
    docker: ['#ecf1fa', '#d9e4f6', '#bdd0ee', '#9cb8e6', '#779ddd', '#487bd1', '#1456c4', '#114aa9', '#0e3e8d', '#0c3272'] as T,
    golang: ['#ebf3f5', '#d6e7ea', '#b8d4db', '#94bfc8', '#6ba7b4', '#38889a', '#00677d', '#00596c', '#004a5a', '#003c48'] as T,
    python: ['#eef3f7', '#dee7ef', '#c5d5e2', '#a8c0d4', '#87a8c3', '#5e8aaf', '#306998', '#295a83', '#234c6d', '#1c3d58'] as T,
};

// Warm neutrals + status colours shared by every instance.
const sand = ['#f6f4ef', '#efece4', '#dedad0', '#c9c4b8', '#a39e92', '#7d786d', '#5d5a54', '#46433e', '#2f2d2a', '#1d1c1a'] as T;
const ok = ['#edf3ef', '#dbe7df', '#bfd6c8', '#a0c1ac', '#7ba98d', '#4e8c65', '#1c6b3a', '#185c32', '#144d2a', '#103e22'] as T;
const warn = ['#f6f1eb', '#ece3d6', '#deceb8', '#ceb694', '#bb9a6b', '#a47738', '#8a5100', '#774600', '#633a00', '#502f00'] as T;
const bad = ['#f7eded', '#efdbdb', '#e3bfbf', '#d5a0a0', '#c57b7b', '#b14e4e', '#9b1c1c', '#851818', '#701414', '#5a1010'] as T;

export function createCacheTheme(pm: PackageManager = (import.meta.env?.VITE_PACKAGE_MANAGER as PackageManager) ?? 'npm') {
    return createTheme({
        colors: {brand: palettes[pm], sand, ok, warn, bad}, // use color="brand" in components, never "npm"/"blue"
        primaryColor: 'brand',
        primaryShade: 6,
        black: '#1d1c1a',
        white: '#ffffff',
        autoContrast: true,
        luminanceThreshold: 0.4,
        focusRing: 'auto',
        cursorType: 'pointer',

        fontFamily: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif",
        fontFamilyMonospace: "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, monospace",
        fontSizes: {xs: rem(12), sm: rem(13), md: rem(14), lg: rem(16), xl: rem(18)},
        lineHeights: {xs: '1.4', sm: '1.45', md: '1.5', lg: '1.5', xl: '1.5'},
        headings: {
            fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
            fontWeight: '900',
            sizes: {
                h1: {fontSize: rem(40), lineHeight: '1.15'},
                h2: {fontSize: rem(32), lineHeight: '1.2'},
                h3: {fontSize: rem(24), lineHeight: '1.25'},
                h4: {fontSize: rem(18), lineHeight: '1.3'},
                h5: {fontSize: rem(16), lineHeight: '1.4'},
                h6: {fontSize: rem(12), lineHeight: '1.4', fontWeight: '600'}, // eyebrow labels
            },
        },

        radius: {xs: rem(3), sm: rem(4), md: rem(6), lg: rem(8), xl: rem(12)},
        defaultRadius: 'md',
        spacing: {xs: rem(8), sm: rem(12), md: rem(16), lg: rem(24), xl: rem(32)},
        shadows: {
            xs: '0 1px 0 rgba(29,28,26,.04)',
            sm: '0 1px 2px rgba(29,28,26,.06)',
            md: '0 4px 12px rgba(29,28,26,.08)',
            lg: '0 8px 24px rgba(29,28,26,.12)', // popovers, waffle menu
            xl: '0 16px 40px rgba(29,28,26,.16)',
        },
        breakpoints: {xs: '30em', sm: '48em', md: '64em', lg: '75em', xl: '90em'},

        components: {
            Button: Button.extend({
                defaultProps: {size: 'md'},
                styles: {root: {fontWeight: 600}},
            }),
            TextInput: TextInput.extend({defaultProps: {size: 'md'}}),
            Textarea: Textarea.extend({
                defaultProps: {size: 'md'},
                styles: {input: {fontFamily: 'var(--mantine-font-family-monospace)', fontSize: rem(12.5)}}
            }),
            Select: Select.extend({defaultProps: {size: 'md'}}),
            Checkbox: Checkbox.extend({defaultProps: {radius: 'xs'}}),
            Card: Card.extend({defaultProps: {radius: 'lg', withBorder: true, padding: 'md'}}),
            Paper: Paper.extend({defaultProps: {radius: 'lg', withBorder: true}}),
            // Pills for versions, tags, dist-tags and cache status. Use ff="monospace" on version badges.
            Badge: Badge.extend({
                defaultProps: {radius: 'xl', variant: 'light'},
                styles: {root: {textTransform: 'none', fontWeight: 500, letterSpacing: 0}},
            }),
            Chip: Chip.extend({defaultProps: {size: 'sm'}}),
            SegmentedControl: SegmentedControl.extend({defaultProps: {radius: 'md'}}),
            Tabs: Tabs.extend({defaultProps: {color: 'brand'}}),
            Kbd: Kbd.extend({styles: {root: {fontFamily: 'var(--mantine-font-family-monospace)'}}}),
            Code: Code.extend({defaultProps: {p: 5, color: 'var(--mantine-color-sand-1)'}}),
            Anchor: Anchor.extend({defaultProps: {underline: 'hover'}}),
            // Dense results lists (package.json check): use verticalSpacing="xs".
            Table: Table.extend({
                defaultProps: {
                    verticalSpacing: 'xs',
                    horizontalSpacing: 'sm',
                    highlightOnHover: true,
                    withRowBorders: true
                },
                styles: {
                    th: {
                        fontSize: rem(12),
                        letterSpacing: '.06em',
                        textTransform: 'uppercase',
                        color: 'var(--mantine-color-dimmed)',
                        fontWeight: 600
                    }
                },
            }),
            Title: Title.extend({styles: {root: {letterSpacing: '-0.02em'}}}),
            // Coloured header bar in the tool's accent.
            AppShell: AppShell.extend({
                styles: {header: {background: 'var(--mantine-color-brand-filled)', color: '#fff', borderBottom: 0}},
            }),
        },

        other: {packageManager: pm},
    });
}

// Page ground, text and borders, matching the mockups. Light scheme only.
export const cssVariablesResolver: CSSVariablesResolver = () => ({
    variables: {},
    light: {
        '--mantine-color-body': '#f6f4ef',
        '--mantine-color-text': '#1d1c1a',
        '--mantine-color-dimmed': '#5d5a54',
        '--mantine-color-default-border': '#dedad0',
        '--mantine-color-default-hover': '#efece4',
        '--mantine-color-placeholder': '#6b6862',
        '--mantine-color-red': '#C24141',
        '--mantine-color-green': '#2F8F55',
        '--mantine-color-orange': '#C98A1B',
    },
    dark: {},
});

export const theme = createCacheTheme("docker");

function AppHeader() {
    const {config, setConfig} = useRegistryContext()
    const {data: registries} = useQuery(fetchRegistriesOptions())
    const {data: last_updated} = useQuery(fetchLastUpdatedOptions())

    if (!config?.url && registries) {
        const reg: Registry = registries[0]
        setConfig({url: reg.url, name: reg.display_name ?? reg.url})
    }

    return (
        <>
            <AppShell.Header p="5">
                <Group justify="space-between" h="100%">
                    <Group>
                        <WaffleMenu/>
                        <Link to="/" style={{
                            textDecoration: 'none',
                            color: 'inherit',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12
                        }}>
                            <ThemeIcon size="40" variant="light">
                                <IconBrandDocker/>
                            </ThemeIcon>
                            <Title order={4}>Docker Registry UI</Title>
                        </Link>
                    </Group>
                    <Group>
                        <Text> Last updated: {formatDate(last_updated?.timestamp ?? "Unable to connect")} </Text>
                    </Group>

                </Group>
            </AppShell.Header>
        </>
    )
}

// Shiki requires async code to load the highlighter
async function loadShiki() {
    const {createHighlighter} = await import('shiki');
    const shiki = await createHighlighter({
        langs: ['dockerfile', 'docker', 'yaml'],
        // You can load supported themes here
        themes: [],
    });

    return shiki;
}

const shikiAdapter = createShikiAdapter(loadShiki);

function RootComponent() {
    return (
        <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} forceColorScheme="light">
            <CodeHighlightAdapterProvider adapter={shikiAdapter}>
                <QueryClientProvider client={queryClient}>
                    <RegistryProvider>
                        <AppShell header={{height: 60}}>
                            <AppHeader/>
                            <AppShell.Main>
                                <Outlet/>
                            </AppShell.Main>
                        </AppShell>
                    </RegistryProvider>
                </QueryClientProvider>
            </CodeHighlightAdapterProvider>
        </MantineProvider>
    )
}
