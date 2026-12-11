import { HistoryAtlasApp } from "../components/history-atlas-app";
import { StarRaftJournal } from "../components/star-raft-journal";
import { buildSearchIndex, getChronicleData, getFootprintData } from "../lib/history-data";

export default async function HomePage() {
  const [{ entries, timeline }, footprint] = await Promise.all([
    getChronicleData(),
    getFootprintData(),
  ]);
  const searchIndex = buildSearchIndex(footprint.people);

  return (
    <>
      <HistoryAtlasApp
        entries={entries}
        timeline={timeline}
        footprint={footprint}
        searchIndex={searchIndex}
      />
      <StarRaftJournal entries={entries} />
    </>
  );
}
