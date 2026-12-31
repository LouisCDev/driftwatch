import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { cloudformation } from './aws.mjs';
import { report, scan } from './drift.mjs';

const sns = new SNSClient({});

export const handler = async () => {
  const results = await scan(cloudformation());
  const Message = report(results);
  if (Message) await sns.send(new PublishCommand({ TopicArn: process.env.TOPIC_ARN, Subject: 'Driftwatch: infrastructure drift', Message }));
  return { stacks: results.length, attention: results.filter((r) => r.state !== 'IN_SYNC').map(({ stack, state }) => ({ stack, state })) };
};
