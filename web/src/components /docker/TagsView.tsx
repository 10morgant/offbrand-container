import {
    ActionIcon,
    Box,
    Button,
    Card,
    Center,
    Checkbox,
    Code,
    CopyButton,
    Drawer,
    EmptyState,
    Flex,
    Grid,
    Group,
    Loader,
    Pagination,
    ScrollArea,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
    Title,
    Tooltip,
} from "@mantine/core";
import {useNavigate} from "@tanstack/react-router";
import {type ReactNode, useEffect, useMemo, useRef, useState} from "react";
import {compareItems, rankings, rankItem} from "@tanstack/match-sorter-utils";
import type {Image, Tag} from "#/logic/types.ts";
import {
    IconArrowDown,
    IconArrowUp,
    IconCheck,
    IconCopy,
    IconFlask,
    IconPackage,
    IconSearch,
    IconTerminal,
} from "@tabler/icons-react";
import {cleanSearch, formatBytes, formatDate, getUrlString} from "#/logic/utils.ts";
import {useRegistryContext} from "#/context/RegistryContext.tsx";
import {isPreRelease} from "#/logic/version.ts";
import {PlatformBadges} from "#/components /docker/PlatformBadges.tsx";
import {VariantBadges} from "#/components /docker/VariantBadges.tsx";

const SHOW_VARIANTS = false
const DEFAULT_PAGE_SIZE = 100;
const PAGE_SIZE_OPTIONS = [25, 50, DEFAULT_PAGE_SIZE, 150, 200, 300, 500, 1000];
type SortKey = 'tag' | 'version' | 'variant' | 'created';
type SortDirection = 'asc' | 'desc';

interface Props {
    data?: Image;
    loading?: boolean
    tag?: string;
}

const getPageSizeFromUrl = () => {
    if (typeof window === 'undefined') {
        return DEFAULT_PAGE_SIZE;
    }

    const params = new URLSearchParams(window.location.search);
    const rawValue = params.get('page_size');
    const parsed = rawValue === null ? NaN : Number.parseInt(rawValue, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_PAGE_SIZE;
};

const getSortIcon = (isActive: boolean, direction: SortDirection) => {
    if (!isActive) return null;
    return direction === 'asc' ? <IconArrowUp size={14}/> : <IconArrowDown size={14}/>;
};

const compareVersions = (left: string, right: string): number => {
    return left.localeCompare(right, undefined, {numeric: true, sensitivity: 'base'});
};

const removeQuotes = (str: string): string => {
    return str.replace(/^"+|"+$/g, '');
}

const uniq = <T, >(a: T[]) => [...new Set(a)];
const shortDigest = (d: string) => d.replace('sha256:', '').slice(0, 12);
const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);

function DetailRow({label, children}: { label: string; children: ReactNode }) {
    return (
        <Stack gap={2}>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>{label}</Text>
            {typeof children === 'string' ? <Text size="sm">{children}</Text> : children}
        </Stack>
    );
}

export function TagView({data, loading = false, tag}: Props) {
    const {config} = useRegistryContext()
    const [search, setSearch] = useState(tag ?? '');
    const [platforms, setPlatforms] = useState<string[]>([]);
    const [variantsCheck, setVariants] = useState<string[]>([]);
    const [pageSize, setPageSize] = useState<number>(() => getPageSizeFromUrl());
    const [page, setPage] = useState(1);
    const [selectedTag, setSelectedTag] = useState<Tag | null>(null);
    const openedForTag = useRef<string | null>(null);
    const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({key: 'version', direction: 'desc'});
    const trimmed = cleanSearch(search)
        .replace(`${data?.namespace_name}/`, '')
        .replace(`${data?.name}:`, '')
        .trim();
    console.table({
        search,
        trimmed,
        registry: data?.registry,
    })
    const navigate = useNavigate();

    const handleClear = () => {
        setSearch('');
        // Drop the tag from the URL too, otherwise a reload would re-apply it
        if (tag !== undefined) {
            void navigate({to: '.', search: (prev) => ({...prev, tag: undefined}), replace: true});
        }
    };

    useEffect(() => {
        setSearch(tag ?? '');
        setPage(1);
        openedForTag.current = null;
    }, [tag]);

    // Open the drawer once for the linked tag, as soon as the image data has loaded
    useEffect(() => {
        if (!tag || openedForTag.current === tag) return;
        const wanted = removeQuotes(tag);
        const match = data?.tags?.find((t) => t.tag === wanted);
        if (match) {
            setSelectedTag(match);
            openedForTag.current = tag;
        }
    }, [tag, data]);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        const nextUrl = new URL(window.location.href);
        if (pageSize === DEFAULT_PAGE_SIZE) {
            nextUrl.searchParams.delete('page_size');
        } else {
            nextUrl.searchParams.set('page_size', pageSize.toString());
        }

        const nextSearch = `${nextUrl.pathname}${nextUrl.search}`;
        if (window.location.pathname + window.location.search !== nextSearch) {
            window.history.replaceState({}, '', nextSearch);
        }
    }, [pageSize]);

    const filteredTags = useMemo(() => {
        if (!data || !data.tags) {
            return []
        }

        const filteredByVariant = data.tags.filter(tag => {
            if (variantsCheck.length === 0) {
                return true;
            }
            return tag.variants?.some(variant => variantsCheck.includes(variant)) ?? false;
        });

        if (!trimmed) return filteredByVariant;

        // Quoted terms ("16-alpine") match a tag exactly, without the quotes
        if (trimmed.startsWith('"')) {
            const exact = removeQuotes(trimmed);
            return filteredByVariant.filter((image) => image.tag === exact);
        }

        const scored = filteredByVariant
            .map((image) => ({
                pkg: image,
                itemRank: rankItem(image.tag, trimmed, {threshold: rankings.WORD_STARTS_WITH})
            }))
            .filter((x) => x.itemRank.passed);
        scored.sort((a, b) => compareItems(a.itemRank, b.itemRank));
        return scored.map((x) => x.pkg);
    }, [trimmed, data, variantsCheck]);

    const sortedTags = useMemo(() => {
        const items = [...filteredTags];

        items.sort((left, right) => {
            const directionMultiplier = sort.direction === 'asc' ? 1 : -1;

            switch (sort.key) {
                case 'tag':
                    return compareVersions(left.tag, right.tag) * directionMultiplier;
                case 'version': {
                    const leftVersion = left.version ?? '';
                    const rightVersion = right.version ?? '';
                    return compareVersions(leftVersion, rightVersion) * directionMultiplier;
                }
                case 'variant': {
                    const leftVariant = (left.variants ?? []).join(', ').toLowerCase();
                    const rightVariant = (right.variants ?? []).join(', ').toLowerCase();
                    return leftVariant.localeCompare(rightVariant) * directionMultiplier;
                }
                case 'created': {
                    const leftDate = new Date(left.created_at).getTime();
                    const rightDate = new Date(right.created_at).getTime();
                    return (leftDate - rightDate) * directionMultiplier;
                }
                default:
                    return 0;
            }
        });

        return items;
    }, [filteredTags, sort.direction, sort.key]);

    const allPlatforms = useMemo(() => uniq(data?.tags?.flatMap((t) => t.platforms) ?? []).sort(), [data?.tags]);
    const allVariants = useMemo(() => uniq(data?.tags?.flatMap((t) => t.variants ?? []) ?? []).sort(), [data?.tags]);


    const totalPages = Math.max(1, Math.ceil(sortedTags.length / pageSize));
    const safePage = Math.min(Math.max(page, 1), totalPages);

    useEffect(() => {
        setPage((current) => Math.min(current, totalPages));
    }, [totalPages]);

    const paginatedTags = useMemo(() => {
        const startIndex = (safePage - 1) * pageSize;
        return sortedTags.slice(startIndex, startIndex + pageSize);
    }, [pageSize, safePage, sortedTags]);

    const handleSort = (key: SortKey) => {
        setSort((current) => {
            if (current.key === key) {
                return {
                    key,
                    direction: current.direction === 'asc' ? 'desc' : 'asc',
                };
            }

            return {
                key,
                direction: key === 'created' ? 'desc' : 'asc',
            };
        });
    };

    const handlePageSizeChange = (value: string | null) => {
        if (!value) {
            return;
        }

        const parsed = Number.parseInt(value, 10);
        if (!Number.isFinite(parsed) || parsed <= 0) {
            return;
        }

        setPageSize(parsed);
        setPage(1);
    };

    return (
        <Grid overflow="visible">
            <Grid.Col span={{base: 12, md: 3}}>
                {/* Sticky below the header; scrolls on its own if the facets are taller than the viewport */}
                <Box pos="sticky" top="calc(var(--app-shell-header-offset, 0rem) + var(--mantine-spacing-md))">
                    <ScrollArea.Autosize
                        mah="calc(100vh - var(--app-shell-header-offset, 0rem) - 2 * var(--mantine-spacing-md))"
                        type="auto" offsetScrollbars>
                        <Stack gap="lg"><Stack gap={0}>
                            <Flex>
                                <Text>Platform</Text>
                                {platforms.length > 0 && (
                                    <Button variant="subtle" size="xs" ml="auto"
                                            onClick={() => setPlatforms([])}>
                                        Clear
                                    </Button>
                                )}
                            </Flex>
                            <Checkbox.Group label="" value={platforms} onChange={setPlatforms}>
                                <Stack gap={6} mt="xs">
                                    {allPlatforms.map((p) => (
                                        <Checkbox key={p} value={p}
                                                  label={p}
                                                  styles={{label: {fontFamily: 'var(--mantine-font-family-monospace)'}}}/>
                                    ))}
                                </Stack>
                            </Checkbox.Group>
                        </Stack>
                            {allVariants.length > 0 && (
                                <Stack gap={0}>
                                    <Flex>
                                        <Text>Variant</Text>
                                        {variantsCheck.length > 0 && (
                                            <Button variant="subtle" size="xs" ml="auto"
                                                    onClick={() => setVariants([])}>
                                                Clear
                                            </Button>
                                        )}
                                    </Flex>
                                    <Checkbox.Group value={variantsCheck} onChange={setVariants}>
                                        <Stack gap={6} mt="xs">
                                            {allVariants.map((v) => (
                                                <Checkbox key={v} value={v} label={v}/>
                                            ))}
                                        </Stack>
                                    </Checkbox.Group>
                                </Stack>
                            )}
                        </Stack>
                    </ScrollArea.Autosize>
                </Box>
            </Grid.Col>

            <Grid.Col span={{base: 12, md: 9}}>
                <Flex mb="sm" align="flex-start" gap="xs">
                    <TextInput flex={1} miw={0} aria-label="Filter tags" leftSection={<IconSearch size={16}/>}
                               placeholder="Filter tags, e.g. 16-alpine or a digest"
                               value={search} onChange={(e) => setSearch(e.currentTarget.value)}/>
                    {search && <Button variant="default" onClick={handleClear}>Clear</Button>}
                </Flex>
                {/*<Card p={0} style={{overflowX: 'auto'}}>*/}


                <Group justify="space-between" align="center" mt="xs" mb="md">
                    <Text size="sm" c="dimmed">
                        Showing {paginatedTags.length > 0 ? (safePage - 1) * pageSize + 1 : 0}-{Math.min(safePage * pageSize, sortedTags.length)} of {sortedTags.length} tags
                    </Text>

                </Group>
                <Card p={0} style={{overflowX: 'auto'}}>
                    <Table>
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th w={400} onClick={() => handleSort('tag')} style={{cursor: 'pointer'}}>
                                    <Flex align="center" gap={4}>
                                        <Text>Tag</Text>
                                        {getSortIcon(sort.key === 'tag', sort.direction)}
                                    </Flex>
                                </Table.Th>
                                <Table.Th w={100} onClick={() => handleSort('version')} style={{cursor: 'pointer'}}>
                                    <Flex align="center" gap={4}>
                                        <Text>Version</Text>
                                        {getSortIcon(sort.key === 'version', sort.direction)}
                                    </Flex>
                                </Table.Th>
                                {SHOW_VARIANTS && (
                                    <Table.Th w={100} onClick={() => handleSort('variant')} style={{cursor: 'pointer'}}>
                                        <Flex align="center" gap={4}>
                                            <Text>Variant</Text>
                                            {getSortIcon(sort.key === 'variant', sort.direction)}
                                        </Flex>
                                    </Table.Th>)}
                                {/*<Table.Th>Digest</Table.Th>*/}
                                {/*<Table.Th>Platform(s)</Table.Th>*/}
                                <Table.Th>Size</Table.Th>
                                <Table.Th onClick={() => handleSort('created')} style={{cursor: 'pointer'}}>
                                    <Flex align="center" gap={4}>
                                        <Text>Date</Text>
                                        {getSortIcon(sort.key === 'created', sort.direction)}
                                    </Flex>
                                </Table.Th>
                                <Table.Th w={80}/>
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {paginatedTags.map((tag) => {
                                const pre = isPreRelease(tag.version ?? "")
                                return (
                                    <Table.Tr key={`${tag.tag}-${tag.digest}`}
                                              onClick={() => setSelectedTag(tag)}
                                              bg={selectedTag?.id === tag.id ? 'var(--mantine-color-default-hover)' : undefined}
                                              style={{cursor: 'pointer'}}>
                                        <Table.Td>
                                            <Group>
                                                <Tooltip label={tag.tag}>
                                                    <Text ff={"monospace"} truncate={"end"}>
                                                        {tag.tag}
                                                    </Text>
                                                </Tooltip>
                                                <Tooltip label={"Pre-release version"} withArrow>
                                                    <div>
                                                        {pre && <IconFlask size={18} color={"gray"}/>}
                                                    </div>
                                                </Tooltip>
                                            </Group>
                                        </Table.Td>
                                        <Table.Td>
                                            <Code>{tag.version ?? '-'}</Code>
                                        </Table.Td>

                                        {/*<Table.Td>
                                <Tooltip label={tag.digest} withArrow>
                                    <Text size="xs" c="dimmed" ff="monospace" style={{cursor: 'default'}}>
                                        {tag.digest !== 'unknown'
                                            ? tag.digest.replace('sha256:', 'sha256:').substring(0, 19) + '…'
                                            : '-'}
                                    </Text>
                                </Tooltip>
                            </Table.Td>*/}
                                        {/*<Table.Td>*/}
                                        {/*    <PlatformBadges platforms={tag.platforms}/>*/}
                                        {/*</Table.Td>*/}
                                        <Table.Td>
                                            <Text size="sm">{formatBytes(tag.size)}</Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text size="xs" c="dimmed">
                                                {formatDate(tag.created_at)}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td onClick={(e) => e.stopPropagation()}>
                                            <CopyButton value={`${data?.name}:${tag.tag}`} timeout={2000}>
                                                {({copied, copy}) => (
                                                    <Tooltip
                                                        label={copied ? 'Copied!' : 'Copy name and tag'}
                                                        withArrow
                                                        position="top"
                                                    >
                                                        <ActionIcon
                                                            color={copied ? 'teal' : 'gray'}
                                                            variant="subtle"
                                                            onClick={copy}
                                                            size="sm"
                                                        >
                                                            {copied ? <IconCheck size={16}/> : <IconCopy size={16}/>}
                                                        </ActionIcon>
                                                    </Tooltip>
                                                )}
                                            </CopyButton>
                                            <CopyButton
                                                value={`docker pull ${getUrlString(config?.url ?? "http://docker.io")}/${data?.namespace_name ?? "library"}/${data?.name}:${tag.tag}`}
                                                timeout={2000}
                                            >
                                                {({copied, copy}) => (
                                                    <Tooltip
                                                        label={copied ? 'Copied!' : 'Copy command'}
                                                        withArrow
                                                        position="top"
                                                    >
                                                        <ActionIcon
                                                            color={copied ? 'teal' : 'gray'}
                                                            variant="subtle"
                                                            onClick={copy}
                                                            size="sm"
                                                        >
                                                            {copied ? <IconCheck size={16}/> :
                                                                <IconTerminal size={16}/>}
                                                        </ActionIcon>
                                                    </Tooltip>
                                                )}
                                            </CopyButton>
                                        </Table.Td>
                                    </Table.Tr>
                                )
                            })}
                        </Table.Tbody>

                    </Table>
                    {loading && (
                        <Center p={40}>
                            <Stack align={"center"}>
                                <Loader color="#2496ED"/>
                                <Text>Loading...</Text>
                            </Stack>
                        </Center>
                    )}
                    {sortedTags.length < 1 && !loading && (
                        <EmptyState
                            withIndicatorBackground
                            icon={<IconPackage/>}
                            title="No tags found"
                            pt={40}
                            pb={40}
                        >
                            <EmptyState.Description>
                                There are no tags for this image available right now.

                            </EmptyState.Description>
                            <EmptyState.Actions>
                                {/*<Button variant="default">Refresh</Button>*/}
                            </EmptyState.Actions>
                        </EmptyState>
                    )}

                    {sortedTags.length > 1 && (
                        <Group justify="center" mt="md" mb={"md"}>
                            <Pagination total={totalPages} value={safePage} onChange={setPage} size="sm"/>
                            <Select
                                value={pageSize.toString()}
                                onChange={handlePageSizeChange}
                                data={PAGE_SIZE_OPTIONS.map((size) => ({
                                    value: size.toString(),
                                    label: `${size} per page`
                                }))}
                                placeholder="Page size"
                                allowDeselect={false}
                                size={"xs"}
                                w={150}
                            />
                        </Group>
                    )}

                </Card>
                <Drawer opened={selectedTag !== null} onClose={() => setSelectedTag(null)} position="right"
                        size="lg" title={<Title order={3} ff="monospace"
                                                fw={700}>{data?.namespace_name}/{data?.name}:{selectedTag?.tag}</Title>}>
                    {selectedTag && (
                        <Stack gap="md">
                            <DetailRow label="Tag"><Code>{selectedTag.tag}</Code></DetailRow>
                            {/*<DetailRow label="Version"><Code>{selectedTag.version ?? '-'}</Code></DetailRow>*/}
                            <DetailRow label="Digest">
                                <Group gap={4} wrap="nowrap">
                                    {/*<Text ff="monospace" size="xs" style={{wordBreak: 'break-all'}}>
                                        {selectedTag.digest}
                                    </Text>*/}
                                    <Code>
                                        {selectedTag.digest}
                                    </Code>
                                    <CopyButton value={selectedTag.digest}>
                                        {({copied, copy}) => (
                                            <ActionIcon variant="subtle" size="sm" onClick={copy}
                                                        color={copied ? 'teal' : 'gray'} aria-label="Copy digest">
                                                {copied ? <IconCheck size={16}/> : <IconCopy size={16}/>}
                                            </ActionIcon>
                                        )}
                                    </CopyButton>
                                </Group>
                            </DetailRow>
                            <DetailRow label="Size">{formatBytes(selectedTag.size)}</DetailRow>
                            <DetailRow label="Date">{formatDate(selectedTag.created_at)}</DetailRow>
                            <DetailRow label="Platforms">
                                <Group gap={4}>
                                    {selectedTag.platforms?.length
                                        ? <PlatformBadges maxDisplay={20} platforms={selectedTag.platforms}/>
                                        : '-'}
                                </Group>
                            </DetailRow>
                            <DetailRow label="Variants">
                                <Group gap={4}>
                                    {selectedTag.variants?.length
                                        ? <VariantBadges maxDisplay={20} variants={selectedTag.variants ?? []} onclick={(variant:string) => {
                                            setSearch("")
                                            setSelectedTag(null)
                                            setVariants([variant])
                                        }}/>
                                        : '-'}
                                </Group>
                            </DetailRow>
                            <DetailRow label="Pull command">
                                <Group gap={4} wrap="nowrap">
                                    <Code block style={{flex: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-all'}}>
                                        {`docker pull ${getUrlString(config?.url ?? "http://docker.io")}/${data?.namespace_name ?? "library"}/${data?.name}:${selectedTag.tag}`}
                                    </Code>
                                    <CopyButton
                                        value={`docker pull ${getUrlString(config?.url ?? "http://docker.io")}/${data?.namespace_name ?? "library"}/${data?.name}:${selectedTag.tag}`}>
                                        {({copied, copy}) => (
                                            <ActionIcon variant="subtle" size="sm" onClick={copy}
                                                        color={copied ? 'teal' : 'gray'} aria-label="Copy command">
                                                {copied ? <IconCheck size={16}/> : <IconCopy size={16}/>}
                                            </ActionIcon>
                                        )}
                                    </CopyButton>
                                </Group>
                            </DetailRow>
                        </Stack>
                    )}
                </Drawer>
                {/*<Table>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Tag</Table.Th>
                                        <Table.Th>Digest</Table.Th>
                                        <Table.Th>Digest</Table.Th>
                                        <Table.Th>Platforms</Table.Th>
                                        <Table.Th ta="right">Size</Table.Th>
                                        <Table.Th ta="right">Pushed</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {shown.map((r) => (
                                        <Table.Tr key={r.digest}>
                                            <Table.Td>
                                                <Group gap={6}>{r.tags.map((t) => (
                                                    <Badge key={t} ff="monospace"
                                                           variant={t === data?.latest ? 'filled' : 'default'}>{t}</Badge>
                                                ))}</Group>
                                            </Table.Td>
                                            <Table.Td><Group gap={0} wrap="nowrap"><Text ff="monospace" size="xs"
                                                                                         c="dimmed">{shortDigest(r.digest)}</Text><Copyable
                                                value={r.digest}/></Group></Table.Td>
                                            <Table.Td><Group gap={4}>{r.platforms.map((p) => <Badge key={p}
                                                                                                    ff="monospace"
                                                                                                    variant="light"
                                                                                                    color="gray">{p}</Badge>)}</Group></Table.Td>
                                            <Table.Td ta="right" ff="monospace" fz="sm">{size(r.size)}</Table.Td>
                                            <Table.Td ta="right" c="dimmed" fz="sm">{ago(r.created_at)}</Table.Td>
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                            {rows.length === 0 &&
                                <Text c="dimmed" ta="center" p="xl">No tags match these filters.</Text>}*/}
                {/*</Card>*/}

            </Grid.Col>
        </Grid>
    )
}