import {createFileRoute, Link} from '@tanstack/react-router'
import {
    Anchor,
    Badge,
    Box,
    Button,
    Card,
    Container,
    Divider,
    Group, NumberFormatter,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
    TextInput,
    Title
} from "@mantine/core";
import {useRegistryContext} from "#/context/RegistryContext.tsx";
import {useQuery} from "@tanstack/react-query";
import {
    fetchImagesOptions,
    fetchNamespacesOptions,
    fetchRegistriesOptions,
    fetchStatsOptions
} from "#/logic/queries.ts";
import {useEffect, useState} from "react";
import {SearchBar} from "#/components /docker/Search.ts";
import {ImageCard} from "#/components /docker/Cards/ImageCard.tsx";
import {NamespaceCard} from "#/components /docker/Cards/NamespaceCard.tsx";

export const Route = createFileRoute('/')({component: Home})

function Home() {
    const {config, setConfig} = useRegistryContext()

    const {data: registries} = useQuery(fetchRegistriesOptions())
    const {data} = useQuery(fetchStatsOptions(config?.url ?? "http://example.com"))
    const {data: ims, isLoading} = useQuery(fetchImagesOptions(config?.url ?? "http://example.com", 24, 0))
    const {data:namespaces, isPending, isPlaceholderData} = useQuery({
        ...fetchNamespacesOptions(config?.url ?? "http://example.com", 6, 0),
    });
    const images = ims?.items ?? []
    const stats = [['Namespaces', data?.namespaces], ['Images', data?.images], ['Tags', data?.tags]];

    const [query, setQuery] = useState('');
    const official = [
        {name: 'nginx', tags: 148, platforms: ['amd64', 'arm64']},
        {name: 'postgres', tags: 412, platforms: ['amd64', 'arm64', 's390x']},
        {name: 'redis', tags: 236, platforms: ['amd64', 'arm64']},
        {name: 'node', tags: 1204, platforms: ['amd64', 'arm64']},
        {name: 'python', tags: 860, platforms: ['amd64', 'arm64']},
        {name: 'alpine', tags: 97, platforms: ['amd64', 'arm64', 's390x']},
    ];
    const pulled = [['library/alpine', '21.4k'], ['library/nginx', '18.9k'], ['library/node', '16.2k'], ['library/postgres', '12.7k']];
    const recent = [['library/redis', '7.4.1', '9 min ago'], ['bitnami/kafka', '3.9', '1 h ago'], ['grafana/loki', '3.3.0', '2 h ago']];
    // const namespaces = [['library', 214], ['bitnami', 389], ['grafana', 22], ['hashicorp', 17]];

    const [source, setSource] = useState(config?.url);
    const [stack, setStack] = useState('');

    const changeRegistry = (reg: string) => {
        if (reg) {
            setSource(reg)
            setConfig({url: reg, name: reg});
        }
    }
    // useEffect(() => {
    //     setSource(registries?.[0]?.url ?? '')
    // }, [registries]);

    return (
        <>
            <Box mb={40} style={{
                background: 'color-mix(in srgb, var(--mantine-color-brand-filled) 9%, var(--mantine-color-body))',
                borderBottom: '1px solid color-mix(in srgb, var(--mantine-color-brand-filled) 22%, var(--mantine-color-body))',
            }}>
                <Container size="lg" pt={64} pb="xl">
                    <Title order={1} mb="xs" fw={800}>Search the <span style={{
                        backgroundColor: "var(--mantine-color-brand-filled)",
                        color: "white",
                        padding: "0 10px"
                    }}>docker mirror</span></Title>
                    {/*<Text c="dimmed" size="lg" mb="lg">Offline Docker registry mirror.</Text>*/}
                    <Text c="dimmed" size="lg" mb="lg"></Text>

                    <Group gap="xs" wrap="nowrap">
                        {/*<TextInput flex={1} size="lg" aria-label="Search images"
                                   placeholder="Search images, e.g. postgres or grafana/grafana"
                                   value={query} onChange={(e) => setQuery(e.currentTarget.value)}/>*/}
                        <SearchBar/>
                        {/*<Button size="lg" component="a"
                                href={`/search?q=${encodeURIComponent(query)}&source=${source}`}>Search</Button>*/}
                    </Group>
                    <Group gap="xs" mt="sm">
                        <Text size="sm" c="dimmed">Source</Text>
                        {registries?.map((s) => (
                            <Badge key={s.url} component="button" ff="monospace" variant={s.url === source ? 'filled' : 'light'}
                                   color={s.url === source ? 'dark' : 'dark'}
                                   onClick={() => changeRegistry(s.url)}>{s.url}</Badge>
                        ))??<Badge variant="light" color="dark">No registries</Badge>}
                    </Group>

                    <Text ta="center" c="dimmed" ff="monospace" size="sm" my="lg">or check a whole stack</Text>
                    <Paper p="sm" style={{borderStyle: 'dashed', borderColor: "black"}} bg={"white"}>
                        <Textarea variant="unstyled" autosize minRows={4}
                                  aria-label="Paste compose file or Dockerfile"
                                  placeholder="Paste docker-compose.yml or a Dockerfile" value={stack}
                                  onChange={(e) => setStack(e.currentTarget.value)}/>
                        <Group>
                            <Button disabled={!stack.trim()}>Check images</Button>
                            <Button variant="default">Upload file</Button>
                        </Group>
                    </Paper>

                    <SimpleGrid cols={3} mt="xl" spacing={0}>
                        {stats.map(([label, value], i) => (
                            <Box key={label} pl={i ? 'md' : 0}
                                 style={i ? {borderLeft: '1px solid color-mix(in srgb, var(--mantine-color-brand-filled) 22%, var(--mantine-color-body))'} : undefined}>
                                <Text fz={30} fw={900} lh={1.2}>
                                    {value?<NumberFormatter value={value} thousandSeparator/>:"-"}
                                </Text>
                                <Text c="dimmed">{label}</Text>
                            </Box>
                        ))}
                    </SimpleGrid>
                </Container>
            </Box>

            <Container size="lg" pb={64}>
                <Title order={6} tt="uppercase" c="dimmed" mb="sm">Images</Title>
                <SimpleGrid cols={{base: 2, sm: 3, lg: 3}} mb="xl">
                    {images.slice(0,6).map((i) => (
                        <ImageCard key={i.name} image={i}/>
                    ))}
                </SimpleGrid>

                <Title order={6} tt="uppercase" c="dimmed" mb="sm">
                    <Anchor component={Link} to={"/namespaces"}>Namespaces</Anchor>
                </Title>
                <SimpleGrid cols={{base: 2, sm: 3, lg: 6}} mb="xl">
                    {namespaces?.items.map((n) => (
                        <NamespaceCard key={n.name} ns={n}/>
                    ))}
                </SimpleGrid>
            </Container>
        </>
    )
}
