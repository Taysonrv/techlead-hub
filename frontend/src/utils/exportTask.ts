/** The primary key of a Movidesk record is never an Azure task number. */
type TaskLink = {
  taskNumber?: number | null;
  taskStatus?: string | null;
  state?: string | null;
  deliveredVersion?: string | null;
  azureWorkItem?: {
    id?: number | null;
    state?: string | null;
    deliveredVersion?: string | null;
  } | null;
};

export function taskExportFields(row: TaskLink) {
  const task = row.azureWorkItem;
  return [
    task?.id ?? row.taskNumber ?? null,
    task?.state ?? row.taskStatus ?? row.state,
    task?.deliveredVersion ?? row.deliveredVersion,
  ] as const;
}
