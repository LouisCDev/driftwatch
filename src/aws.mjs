import {
  CloudFormationClient, DescribeStackDriftDetectionStatusCommand, DescribeStackResourceDriftsCommand,
  DetectStackDriftCommand, paginateListStacks,
} from '@aws-sdk/client-cloudformation';

export function cloudformation(client = new CloudFormationClient({})) {
  return {
    async listStacks() {
      const names = [];
      const StackStatusFilter = ['CREATE_COMPLETE', 'UPDATE_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE', 'IMPORT_COMPLETE'];
      for await (const page of paginateListStacks({ client }, { StackStatusFilter })) names.push(...page.StackSummaries.map((s) => s.StackName));
      return names;
    },
    detect: async (StackName) => (await client.send(new DetectStackDriftCommand({ StackName }))).StackDriftDetectionId,
    status: (StackDriftDetectionId) => client.send(new DescribeStackDriftDetectionStatusCommand({ StackDriftDetectionId })),
    drifts: async (StackName) => (await client.send(new DescribeStackResourceDriftsCommand({
      StackName, StackResourceDriftStatusFilters: ['MODIFIED', 'DELETED'],
    }))).StackResourceDrifts,
  };
}
