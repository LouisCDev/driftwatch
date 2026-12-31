# Driftwatch

Finds infrastructure that was changed by hand. Every morning it runs CloudFormation drift detection on each stack and emails what differs, property by property.

```mermaid
flowchart LR
  S[EventBridge Scheduler] --> L[Lambda] --> CFN[CloudFormation drift detection]
  L -- only when something is wrong --> SNS[SNS email]
```

A stack that cannot be checked is reported as `UNKNOWN`, never as clean.

## Deploy

```sh
node --test
terraform -chdir=terraform init && terraform -chdir=terraform apply
```

It emails an existing SNS topic (`topic_name`). Create the topic and confirm the subscription first.

## Try it

The deployment includes a small `driftwatch-demo` stack.

```sh
URL=$(aws sqs get-queue-url --queue-name driftwatch-demo --query QueueUrl --output text)
aws sqs set-queue-attributes --queue-url "$URL" --attributes VisibilityTimeout=99   # change it by hand
aws lambda invoke --function-name driftwatch out.json && cat out.json
aws sqs set-queue-attributes --queue-url "$URL" --attributes VisibilityTimeout=30   # put it back
```

## Cost

One run a day of Lambda, EventBridge Scheduler and SNS email is within the free allowances, and drift detection on AWS resources has no charge.

## Limits

- CloudFormation stacks only, in one region. Terraform-managed resources are not covered.
- The role can read SQS and SSM Parameter Store. Stacks with other resource types need matching read permissions, and show as `UNKNOWN` or partly checked until then.
