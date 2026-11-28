import {createFileRoute, Link} from '@tanstack/react-router'
import {
    ActionIcon,
    Anchor,
    Badge,
    Box,
    Breadcrumbs,
    Code,
    Container,
    CopyButton,
    Group,
    Stack,
    Text,
    Title,
    Tooltip
} from "@mantine/core";
import {IconCheck, IconCopy, IconHome, IconHomeFilled} from "@tabler/icons-react";
import {useQuery} from "@tanstack/react-query";
import {fetchNamespaceImageOptions} from "#/logic/queries.ts";
import {useRegistryContext} from "#/context/RegistryContext.tsx";
import {BreadcrumItem} from "#/components /core/BreadcrumItem.tsx";
import type {Tag} from "#/logic/types.ts";
import {TagView} from "#/components /docker/TagsView.tsx";

export const Route = createFileRoute('/$namespace/$image/')({
    component: RouteComponent,
})


type Row = {
    digest: string;
    tags: string[];
    platforms: string[];
    variants: string[];
    size: number;
    created_at: string
};

const LIMIT = 200; // render cap; "Show all" lifts it. Use a virtualised list if you routinely exceed ~2000 tags.


const group = (tags: Tag[]): Row[] => {
    const m = new Map<string, Row>();
    for (const t of tags) {
        const r = m.get(t.digest) ?? {
            digest: t.digest,
            tags: [],
            platforms: t.platforms,
            variants: t.variants ?? [],
            size: t.size,
            created_at: t.created_at
        };
        r.tags.push(t.tag);
        m.set(t.digest, r);
    }
    return [...m.values()].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
};

function Copyable({value}: { value: string }) {
    return (
        <CopyButton value={value}>
            {({copied, copy}) => (
                <Tooltip label={copied ? 'Copied' : 'Copy'}>
                    <ActionIcon variant="subtle" color={copied ? 'ok' : 'gray'} onClick={copy} aria-label="Copy">
                        {copied ? <IconCheck size={16}/> : <IconCopy size={16}/>}
                    </ActionIcon>
                </Tooltip>
            )}
        </CopyButton>
    );
}


function RouteComponent() {
    const {namespace, image} = Route.useParams()
    const {config} = useRegistryContext()
    const {
        data,
        isError,
        error,
        isLoading
    } = useQuery(fetchNamespaceImageOptions(config?.url ?? "http://example.com", namespace, image))

    const breadcrumbItems = [
        {title: <IconHomeFilled size={18}/>, href: '/'},
        {title: namespace, href: '/$namespace'},
        {title: image, href: ''},
    ].map((item, index) => (
        <BreadcrumItem key={index} item={item} params={{namespace: namespace}}/>
    ));
    const pull = `docker pull ${config?.url}/${namespace}/${image}:${data?.latest ?? 'latest'}`;


    return (
        <>
            {isError && <Box bg={"red"}>
                <Container pt={5} pb={5}>
                    <Stack gap={60} align={"center"}>
                        <Title order={3}>{error.message}</Title>
                    </Stack>
                </Container>
            </Box>}
            <Box mb={40} style={{
                background: 'color-mix(in srgb, var(--mantine-color-brand-filled) 9%, var(--mantine-color-body))',
                borderBottom: '1px solid color-mix(in srgb, var(--mantine-color-brand-filled) 22%, var(--mantine-color-body))',
            }}>
                <Container size="xl" py="lg">
                    <Breadcrumbs mb="xs" separator="/" styles={{
                        breadcrumb: {
                            fontFamily: 'var(--mantine-font-family-monospace)',
                            fontSize: 'var(--mantine-font-size-xs)'
                        }
                    }}>
                        <Anchor c="dimmed" component={Link} to={`/`}><IconHomeFilled size={16} /></Anchor>
                        <Anchor c="dimmed" component={Link} to={`/$namespace`} params={{namespace}}>{data?.namespace_name}</Anchor>
                        <Text c="dimmed" span>{data?.name}</Text>
                    </Breadcrumbs>

                    <Group gap="sm" align="baseline">
                        <Title order={2}>{data?.name}</Title>
                        <Badge color={data?.self_hosted ? 'brand' : 'gray'}
                               variant={data?.self_hosted ? 'light' : 'default'}>
                            {data?.self_hosted ? 'Self-hosted' : `Mirrored from ${config?.name ?? 'unknown'}`}
                        </Badge>
                    </Group>
                    <Text c="dimmed" mt={4} mb="md">{data?.tags.length.toLocaleString()} tags
                    </Text>

                    <Group gap={0} wrap="nowrap" maw={640} mb="xl" bg="white" style={{
                        border: '1px solid var(--mantine-color-default-border)',
                        borderRadius: 'var(--mantine-radius-md)'
                    }}>
                        <Code bg="transparent" px="sm" flex={1}
                              style={{overflowX: 'auto', whiteSpace: 'nowrap'}}>{pull}</Code>
                        <Copyable value={pull}/>
                    </Group>
                </Container>
            </Box>
            <Container size="xl">
                <TagView data={data} loading={isLoading}/>
            </Container>
        </>
    )
}
