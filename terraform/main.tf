variable "topic_name" {
  description = "Existing SNS topic that emails the report"
  type        = string
  default     = "pulse-alerts"
}

data "aws_sns_topic" "alerts" {
  name = var.topic_name
}

# A small stack to watch, so the detector can be tried safely
resource "aws_cloudformation_stack" "demo" {
  name = "${var.name}-demo"
  template_body = jsonencode({
    Resources = {
      Queue   = { Type = "AWS::SQS::Queue", Properties = { QueueName = "${var.name}-demo", VisibilityTimeout = 30 } }
      Setting = { Type = "AWS::SSM::Parameter", Properties = { Name = "/${var.name}/demo", Type = "String", Value = "expected" } }
    }
  })
}

resource "aws_cloudwatch_log_group" "logs" {
  name              = "/aws/lambda/${var.name}"
  retention_in_days = 14
}

resource "aws_iam_role" "lambda" {
  name               = var.name
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

# Drift detection reads resources with the caller's permissions, so each watched type needs a read grant
resource "aws_iam_role_policy" "lambda" {
  name = "drift"
  role = aws_iam_role.lambda.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "cloudformation:ListStacks", "cloudformation:DetectStackDrift", "cloudformation:DetectStackResourceDrift",
          "cloudformation:DescribeStackDriftDetectionStatus", "cloudformation:DescribeStackResourceDrifts",
          "cloudformation:BatchDescribeTypeConfigurations",
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "sqs:GetQueueAttributes", "sqs:GetQueueUrl", "sqs:ListQueueTags",
          "ssm:GetParameter", "ssm:GetParameters", "ssm:DescribeParameters", "ssm:ListTagsForResource",
        ]
        Resource = "*"
      },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.logs.arn}:*" },
      { Effect = "Allow", Action = "sns:Publish", Resource = data.aws_sns_topic.alerts.arn },
    ]
  })
}

resource "aws_lambda_function" "scan" {
  function_name    = var.name
  role             = aws_iam_role.lambda.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "handler.handler"
  timeout          = 300
  filename         = data.archive_file.code.output_path
  source_code_hash = data.archive_file.code.output_base64sha256
  environment {
    variables = { TOPIC_ARN = data.aws_sns_topic.alerts.arn }
  }
  depends_on = [aws_cloudwatch_log_group.logs]
}

resource "aws_iam_role" "scheduler" {
  name = "${var.name}-scheduler"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "scheduler.amazonaws.com" } }]
  })
}

resource "aws_iam_role_policy" "scheduler" {
  name = "invoke"
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.scan.arn }]
  })
}

resource "aws_scheduler_schedule" "daily" {
  name                         = "${var.name}-daily"
  schedule_expression          = "cron(0 8 * * ? *)"
  schedule_expression_timezone = "America/New_York"
  flexible_time_window { mode = "OFF" }
  target {
    arn      = aws_lambda_function.scan.arn
    role_arn = aws_iam_role.scheduler.arn
  }
}

locals {
  github_statements = [{ Effect = "Allow", Action = ["lambda:UpdateFunctionCode", "lambda:GetFunctionConfiguration"], Resource = aws_lambda_function.scan.arn }]
}
