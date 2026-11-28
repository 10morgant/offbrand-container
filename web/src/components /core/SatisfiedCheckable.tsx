import type {CheckImage} from "#/logic/types.ts";
import {Badge, Grid, Paper, Stack, Text} from "@mantine/core";
import {Link} from "@tanstack/react-router";

export function SatisfiedCheckable({result}: { result: CheckImage }) {

    const namespace = result.repository.split('/')[0];
    const image = result.repository.split('/')[1];
    return (
        <Paper key={result.image} p="sm" style={{borderStyle: 'dashed', borderColor: "black"}} bg={"white"} mb={10}>
            <Grid>
                <Grid.Col span={1}>
                    <Badge variant={"light"} color="var(--mantine-color-green)">
                        Available
                    </Badge>
                </Grid.Col>
                <Grid.Col span={11}>
                    <Stack gap={5}>
                        <Link to={`/$namespace/$image`}
                              params={{namespace, image}}
                              search={{tag: `"${result.tag}"`}}>
                            {/*<Text fw={900} ff="monospace">{result.registry}/{result.repository}:{result.tag}</Text>*/}
                            <Text fw={900} ff="monospace">{result.image}</Text>
                        </Link>
                    </Stack>
                </Grid.Col>
            </Grid>
        </Paper>
    );
}