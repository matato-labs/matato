@architecture
Feature: Application dependency boundaries
  Scenario: The application respects every dependency rule
    Given the application's TypeScript project
    When the dependency graph is checked
    Then all of these rules pass and none are omitted:
      | shared stays independent of application layers and Node/Electron                                      |
      | UI stays independent of backend and Node/Electron                                                     |
      | domains use ports, not adapter or I/O/framework implementations                                       |
      | adapters stay independent of entrypoints and UI                                                      |
      | server API uses services, not storage/Pi/browser/providers or filesystem/database/native-secret implementations |
      | domain consumers use public root index.ts exports                                                    |
      | runtime file cycles                                                                                  |

  Scenario: Forbidden dependencies include private domain imports
    Given a project with forbidden layer, implementation and private domain imports
    When the dependency graph is checked
    Then each forbidden dependency is reported exactly once

  Scenario: Business helpers and composition are allowed
    Given a project using public ports, business helpers and composition roots
    When the dependency graph is checked
    Then no dependency violations are reported

  Scenario: TypeScript syntax cannot conceal dependencies
    Given imports and re-exports using aliases, extensions and directory indexes
    When the dependency graph is checked
    Then the scanner distinguishes runtime edges from type-only edges
    And it reports the forbidden imports including the private domain alias

  Scenario Outline: A missing local module fails the scan
    Given a local import of "<specifier>" that cannot resolve
    When the scanner tries to build the graph
    Then it identifies the missing module "<specifier>" in the importing file

    Examples:
      | specifier     |
      | ./missing     |
      | @app/missing  |
      | ./missing.css |
      | ./empty       |
      | src/missing   |

  Scenario: An empty project cannot pass the checks
    Given a project without source files
    When the scanner tries to build the graph
    Then it reports that no source files were found

  Scenario: Runtime cycles include self-imports
    Given a three-file runtime cycle and a self-import
    When the dependency graph is checked
    Then both runtime cycles are reported with their paths

  Scenario: Type-only dependencies break runtime cycles
    Given cycles containing at least one type-only edge
    When the dependency graph is checked
    Then no dependency violations are reported
