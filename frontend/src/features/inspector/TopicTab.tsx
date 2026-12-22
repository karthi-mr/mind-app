import { AttachmentsSection } from "./sections/AttachmentsSection";
import { CommentsSection } from "./sections/CommentsSection";
import { EquationSection } from "./sections/EquationSection";
import { FieldsSection } from "./sections/FieldsSection";
import { ImageSection } from "./sections/ImageSection";
import { LabelsSection } from "./sections/LabelsSection";
import { LinkSection } from "./sections/LinkSection";
import { MarkersSection } from "./sections/MarkersSection";
import { TaskSection } from "./sections/TaskSection";
import { useSelectionInfo } from "./inspectorState";
import { Empty } from "./shared";

export function TopicTab() {
  const { sheet, ids, topic } = useSelectionInfo();
  if (!sheet || ids.length === 0)
    return <Empty>Select a topic to add markers, labels, links and more.</Empty>;
  return (
    <div key={ids.join(",")}>
      <MarkersSection sheet={sheet} ids={ids} />
      <LabelsSection sheet={sheet} ids={ids} />
      {topic ? (
        <>
          <LinkSection sheet={sheet} topic={topic} />
          <ImageSection topic={topic} />
          <AttachmentsSection topic={topic} />
          <EquationSection topic={topic} />
          <TaskSection topic={topic} />
          <FieldsSection sheet={sheet} topic={topic} />
          <CommentsSection topic={topic} />
        </>
      ) : (
        <Empty>
          {ids.length} topics selected. Select one topic to edit its link, image, files, equation,
          task and comments.
        </Empty>
      )}
    </div>
  );
}
