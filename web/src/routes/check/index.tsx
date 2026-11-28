import {createFileRoute, useLocation, useNavigate} from '@tanstack/react-router'
import {
    Badge,
    Box,
    Button,
    Container,
    Flex,
    Group,
    Paper,
    Progress,
    Skeleton,
    Stack,
    Text,
    Textarea,
    Title
} from "@mantine/core";
import {CodeHighlight} from "@mantine/code-highlight";
import {useQuery} from "@tanstack/react-query";
import {checkFileOptions} from "#/logic/queries.ts";
import {useRegistryContext} from "#/context/RegistryContext.tsx";
import {UnsatisfiedCheckable} from "#/components /core/UnsatisfiedCheckable.tsx";
import {SatisfiedCheckable} from "#/components /core/SatisfiedCheckable.tsx";
import {useState} from "react";

export const Route = createFileRoute('/check/')({
    component: RouteComponent,
})

function percent(value: number, total: number): number {
    if (total === 0) {
        return 0;
    }
    return ((value / total) * 100)
}

function RouteComponent() {
    const navigate = useNavigate();
    const {config} = useRegistryContext()
    const stack = useLocation({select: (location) => location.state.stack});
    const [fileContents, setFileContents] = useState('');

    if (!stack) {
        return (
            <Container size="xl" pt={64} pb="xl">
                <Stack gap={10}>
                    <Title order={1} mb="xs" fw={800}>Dependency check</Title>
                </Stack>
                <Paper p="sm" style={{borderStyle: 'dashed', borderColor: "black"}} bg={"white"}>
                    <Textarea variant="unstyled" autosize minRows={4}
                              aria-label="Paste compose file or Dockerfile"
                              placeholder="Paste docker-compose.yml or a Dockerfile" value={stack}
                              onChange={(e) => setFileContents(e.currentTarget.value)}/>
                    <Group>
                        <Button disabled={!fileContents.trim()}
                                onClick={() => {
                                    navigate({to: '/check', state: {stack: fileContents}})
                                }}
                        >Check images</Button>
                        <Button variant="default">Upload file</Button>
                    </Group>
                </Paper>
            </Container>
        )
    }

    const {data, isLoading, isError} = useQuery(checkFileOptions(config?.url ?? "http://example.com", stack));

    const satisfied = data?.images.filter((result) => result.status === 'satisfied') ?? [];
    const unavailable = data?.images.filter((result) => result.status === 'unavailable') ?? [];
    const missing = data?.images.filter((result) => result.status === 'missing') ?? [];
    const uncheckable = data?.images.filter((result) => result.status === 'uncheckable') ?? [];
    const total = satisfied.length + unavailable.length + missing.length + uncheckable.length;
    const badgeValues = {
        satisfied: satisfied.length,
        missing: missing.length,
        unavailable: unavailable.length,
        uncheckable: uncheckable.length
    }
    const badgeColors = {
        satisfied: "var(--mantine-color-green)",
        unavailable: "var(--mantine-color-red)",
        missing: "var(--mantine-color-orange)",
        uncheckable: "var(--mantine-color-red)"
    }

    if (isError) {
        return <p>Error occurred while checking the file.</p>;
    }

    return (
        <>
            <Box mb={40} style={{
                background: 'color-mix(in srgb, var(--mantine-color-brand-filled) 9%, var(--mantine-color-body))',
                borderBottom: '1px solid color-mix(in srgb, var(--mantine-color-brand-filled) 22%, var(--mantine-color-body))',
            }}>
                <Container size="xl" pt={64} pb="xl">
                    <Stack gap={10}>
                        <Title order={1} mb="xs" fw={800}>Dependency check</Title>
                        <Skeleton animate visible={isLoading}>
                            <Progress.Root size="md">
                                {satisfied.length > 1 && (
                                    <Progress.Section
                                        value={percent(satisfied.length, total)}
                                        color="var(--mantine-color-green)"
                                        ml={0}
                                        mr={1}
                                    />
                                )}
                                {missing.length > 1 && (
                                    <Progress.Section
                                        value={percent(missing.length, total)}
                                        color="var(--mantine-color-orange)"
                                        ml={(satisfied.length > 1) ? 1 : 0}
                                        mr={(unavailable.length > 1 || uncheckable.length > 1 || unavailable.length > 1) ? 1 : 0}
                                    />
                                )}
                                {unavailable.length > 1 && (
                                    <Progress.Section
                                        value={percent(unavailable.length, total)}
                                        color="var(--mantine-color-red)"
                                        ml={missing.length > 1 ? 1 : 0}
                                        mr={(uncheckable.length > 1) ? 1 : 0}
                                    />
                                )}
                                {uncheckable.length > 1 && (
                                    <Progress.Section
                                        value={percent(uncheckable.length, total)}
                                        color="var(--mantine-color-red)"
                                        ml={unavailable.length > 1 ? 1 : 0}
                                        mr={0}
                                    />
                                )}
                                <Progress.Section value={percent(uncheckable.length, total)}
                                                  color="var(--mantine-color-red)" ml={1} mr={1}>
                                </Progress.Section>
                            </Progress.Root>
                        </Skeleton>
                        <Flex justify={"start"} gap={10}>
                            {Object.keys(badgeValues).map((key) => {
                                const count = badgeValues[key as keyof typeof badgeValues];
                                return (
                                <Badge key={key} variant={"light"}
                                       maw={"250"}
                                       color={badgeColors[key as keyof typeof badgeColors]}
                                       size="lg" tt={"capitalize"}>
                                    {count.toLocaleString()} {key}
                                </Badge>
                            )})}
                            {/*<Badge variant={"light"} color="var(--mantine-color-green)" size="lg">
                                {satisfied.length} Satisfied
                            </Badge>
                            <Badge variant={"light"} color="var(--mantine-color-orange)" size="lg">
                                {missing.length} Missing
                            </Badge>
                            <Badge variant={"light"} color="var(--mantine-color-red)" size="lg">
                                {unavailable.length} Unavailable
                            </Badge>
                            <Badge variant={"light"} color="var(--mantine-color-red)" size="lg">
                                {uncheckable.length} Uncheckable
                            </Badge>*/}
                        </Flex>
                        <Paper p="sm" style={{borderStyle: 'dashed', borderColor: "black"}} bg={"white"}>
                            <CodeHighlight
                                withExpandButton
                                defaultExpanded={false}
                                code={stack} language={data?.type} radius="md"/>
                        </Paper>
                    </Stack>
                </Container>
            </Box>
            <Container size="xl" pt={0} pb="xl">
                <Text tt={"uppercase"}>
                    Unavailable · {(unavailable.length + missing.length + uncheckable.length).toLocaleString()}
                </Text>
                {unavailable.map((result) => (
                    <UnsatisfiedCheckable key={result.image} result={result}/>
                ))}

                {missing.map((result) => (
                    <UnsatisfiedCheckable key={result.image} result={result}/>
                ))}

                {uncheckable.map((result) => (
                    <UnsatisfiedCheckable key={result.image} result={result}/>
                ))}
            </Container>
            <Container size="xl" pt={20} pb="xl">
                <Text tt={"uppercase"}>Satisfied · {satisfied.length.toLocaleString()}</Text>

                {satisfied.map((result) => (
                    <SatisfiedCheckable key={result.image} result={result}/>
                ))}
            </Container>
        </>
    )
}
