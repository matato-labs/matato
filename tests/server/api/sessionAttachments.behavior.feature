@behavior
Feature: Session attachments

  @backend
  Scenario: Queued attachments stay in the workspace and reach Pi as paths only
    When I queue an attachment for a working session
    Then queued attachments stay in the workspace and reach Pi as paths only

  @isolated
  Scenario: Private web ingress stores an attachment for the server-side Pi process
    When I upload through private web ingress
    Then private web ingress stores an attachment for the server-side Pi process

  @backend
  Scenario: Rejected attachments leave the workspace and turn queue unchanged
    When I submit rejected attachment payloads
    Then rejected attachments leave the workspace and turn queue unchanged

  @backend
  Scenario: An attachments symlink cannot redirect an upload outside the workspace
    When the attachments directory points outside the workspace
    Then an attachments symlink cannot redirect an upload outside the workspace
