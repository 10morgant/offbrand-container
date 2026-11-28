import {Badge, Grid, Paper, Stack, Text} from "@mantine/core";
import type {CheckImage} from "#/logic/types.ts";

export function UnsatisfiedCheckable({result}: { result: CheckImage }) {
    return (
        <Paper key={result.image} p="sm" style={{borderStyle: 'dashed', borderColor: "black"}} bg={"white"} mb={10}>
            <Grid>
                <Grid.Col span={1}>
                    <Badge variant={"light"} color="var(--mantine-color-red)" tt={"Capitalize"}>
                        {result.status}
                    </Badge>
                </Grid.Col>
                <Grid.Col span={11}>
                    <Stack gap={5}>
                        {/*<Text fw={900} ff="monospace">{result.registry}/{result.repository}:{result.tag}</Text>*/}
                        <Text fw={900} ff="monospace">{result.image}</Text>
                        <Text fz={12} c="dimmed" ff="monospace">{result.reason}</Text>
                    </Stack>
                </Grid.Col>
            </Grid>
        </Paper>
    );
}