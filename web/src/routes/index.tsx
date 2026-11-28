import {createFileRoute, Link, useNavigate} from '@tanstack/react-router'
import {
    Anchor,
    Badge,
    Box,
    Button,
    Container,
    Group,
    NumberFormatter,
    Paper,
    SimpleGrid,
    Text,
    Textarea,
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
import {useState} from "react";
import {SearchBar} from "#/components /docker/Search.ts";
import {ImageCard} from "#/components /docker/Cards/ImageCard.tsx";
import {NamespaceCard} from "#/components /docker/Cards/NamespaceCard.tsx";

export const Route = createFileRoute('/')({component: Home})

function Home() {
    const navigate = useNavigate();
    const {config, setConfig} = useRegistryContext()

    const {data: registries} = useQuery(fetchRegistriesOptions())
    const {data} = useQuery(fetchStatsOptions(config?.url ?? "http://example.com"))
    const {data: ims, isLoading} = useQuery(fetchImagesOptions(config?.url ?? "http://example.com", 24, 0))
    const {data: namespaces, isPending, isPlaceholderData} = useQuery({
        ...fetchNamespacesOptions(config?.url ?? "http://example.com", 6, 0),
    });
    const images = ims?.items ?? []
    const stats = [['Namespaces', data?.namespaces], ['Images', data?.images], ['Tags', data?.tags]];

    const [source, setSource] = useState(config?.url);
    const [stack, setStack] = useState('');

    const changeRegistry = (reg: string) => {
        if (reg) {
            setSource(reg)
            setConfig({url: reg, name: reg});
        }
    }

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
                        <SearchBar/>
                    </Group>
                    <Group gap="xs" mt="sm">
                        <Text size="sm" c="dimmed">Source</Text>
                        {registries?.map((s) => (
                            <Badge key={s.url} component="button" ff="monospace"
                                   variant={s.url === source ? 'filled' : 'light'}
                                   color={s.url === source ? 'dark' : 'dark'}
                                   onClick={() => changeRegistry(s.url)}>{s.url}</Badge>
                        )) ?? <Badge variant="light" color="dark">No registries</Badge>}
                    </Group>

                    <Text ta="center" c="dimmed" ff="monospace" size="sm" my="lg">or check a whole stack</Text>
                    <Paper p="sm" style={{borderStyle: 'dashed', borderColor: "black"}} bg={"white"}>
                        <Textarea variant="unstyled" autosize minRows={4}
                                  aria-label="Paste compose file or Dockerfile"
                                  placeholder="Paste docker-compose.yml or a Dockerfile" value={stack}
                                  onChange={(e) => setStack(e.currentTarget.value)}/>
                        <Group>
                            <Button disabled={!stack.trim()} onClick={() => navigate({to: '/check', state: {stack}})}
                            >Check images</Button>
                            {/*<Button variant="default">Upload file</Button>*/}
                        </Group>
                    </Paper>

                    <SimpleGrid cols={3} mt="xl" spacing={0}>
                        {stats.map(([label, value], i) => (
                            <Box key={label} pl={i ? 'md' : 0}
                                 style={i ? {borderLeft: '1px solid color-mix(in srgb, var(--mantine-color-brand-filled) 22%, var(--mantine-color-body))'} : undefined}>
                                <Text fz={30} fw={900} lh={1.2}>
                                    {value ? <NumberFormatter value={value} thousandSeparator/> : "-"}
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
                    {images.slice(0, 6).map((i) => (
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
