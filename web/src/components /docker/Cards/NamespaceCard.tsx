import {Card, Group, Text} from "@mantine/core";
import {Link} from "@tanstack/react-router";
import {IconFolder, IconFolderOpen} from "@tabler/icons-react";
import type {Namespace} from "#/logic/types.ts";

export function NamespaceCard({ns}: { ns?: Namespace }) {
    if (!ns) {
        return (
            <Card p="sm" radius="md" withBorder style={{height: "100%"}}>
                <Group align={"center"} justify={"center"} style={{height: "100%"}}>
                    <Text c={"dimmed"}>No namespace</Text>
                </Group>
            </Card>
        )
    }
    return (
        <Card key={ns.name} component={Link} to={`/${ns.name}`}>
            <Text ff="monospace" fw={600}>{ns.name}</Text>
            <Text size="sm" c="dimmed" mb="xs">{ns.num_images} images</Text>
            {/*<Group gap={4}>{i.platforms.map((p) => <Badge key={p} ff="monospace"
                                                                          variant="default">{p}</Badge>)}</Group>*/}
        </Card>
    )
}